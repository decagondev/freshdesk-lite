import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import {
  configureMessaging,
  dispatchMessage,
  eligibility,
} from "../../app/messaging.ts";
import { receiveMessage } from "../../app/messaging-inbound.ts";
const sender = "requester@north.example";
const base = { sender, verified: true };
const input = {
  ...base,
  kind: "message",
  providerId: "m1",
  conversation: "c1",
  text: "Hello",
};
const headers = { "if-match": '"1"', "idempotency-key": "send-one" };
test("verified inbound with matching email stays separate, duplicates do not renew the window and no template sends", async (t) => {
  const { db, call, login } = await staged(t);
  const agent = await login("agent");
  const now = Date.now();
  const receive = (data: object, at = now) =>
    receiveMessage(db, "north", data, () => new Date(at));
  await assert.rejects(receive(input), /disabled/);
  await configureMessaging(db, "north", true);
  await assert.rejects(receive({ ...input, verified: false }));
  const [one, two] = await Promise.all([receive(input), receive(input)]);
  assert.equal(one.ticket, two.ticket);
  assert.notEqual(one.duplicate, two.duplicate);
  await assert.rejects(receive({ ...input, text: "Different" }), /Conflicting/);
  await assert.rejects(
    receive({ ...input, providerId: "other", sender: "other" }),
    /another identity/,
  );
  const path = "/v1/agent/tickets/" + one.ticket;
  const read = async () => (await call("GET", path, agent)).json();
  const ticket = await read();
  assert.equal(ticket.version, 1);
  assert.equal(ticket.messaging.reason, "No current opt-in");
  assert.equal(
    (await call("GET", "/v1/me/tickets/" + one.ticket, await login()))
      .statusCode,
    404,
  );
  const post = (extra = {}) =>
    call(
      "POST",
      path + "/replies",
      agent,
      { body: "Reply", ...extra },
      headers,
    );
  assert.equal((await post()).statusCode, 409);
  assert.equal((await read()).version, 1);
  await receive({ ...base, kind: "opt_in", providerId: "yes" });
  await receive(input, now + 1000);
  const at = (offset: number) =>
    eligibility(
      db,
      ticket.workspace_id,
      ticket.requester_id,
      new Date(now + 86400000 + offset),
    );
  assert.equal((await at(-1)).reason, null);
  assert.equal((await at(0)).reason, "Reply window expired");
  assert.equal((await at(1)).reason, "Reply window expired");
  assert.equal((await post({ template: "outside" })).statusCode, 400);
  assert.equal((await post()).statusCode, 201);
  assert.equal((await post()).statusCode, 201);
  assert.equal(
    await dispatchMessage(db, () => new Date(now + 86400000)),
    "blocked",
  );
  assert.equal(
    (await db.query("SELECT * FROM simulated_messages")).rowCount,
    0,
  );
  assert.equal((await read()).messages[1].messaging, "blocked");
});
test("dispatch uses original channel once, opt-out blocks queued replies across threads and disable persists", async (t) => {
  const { db, call, login } = await staged(t);
  const agent = await login("agent");
  const receive = (data: object) => receiveMessage(db, "north", data);
  await configureMessaging(db, "north", true);
  await receive({ ...base, kind: "opt_in", providerId: "in" });
  const { ticket } = await receive(input);
  const path = "/v1/agent/tickets/" + ticket;
  const submit = (version: number, kind = "replies") =>
    call(
      "POST",
      path + "/" + kind,
      agent,
      { body: "Response" },
      { "idempotency-key": randomUUID(), "if-match": '"' + version + '"' },
    );
  assert.equal((await submit(1)).statusCode, 201);
  assert.equal(await dispatchMessage(db), "sent");
  assert.equal(await dispatchMessage(db), null);
  const out = await db.query(
    "SELECT conversation,recipient,body FROM simulated_messages",
  );
  assert.deepEqual(out.rows, [
    { conversation: "c1", recipient: sender, body: "Response" },
  ]);
  assert.equal((await submit(2)).statusCode, 201);
  await receive({ ...base, kind: "opt_out", providerId: "stop" });
  assert.equal((await submit(3)).statusCode, 409);
  assert.equal((await submit(3, "notes")).statusCode, 201);
  assert.equal(await dispatchMessage(db), null);
  await receive({ ...base, kind: "opt_in", providerId: "again" });
  assert.equal((await submit(4)).statusCode, 201);
  await configureMessaging(db, "north", false);
  await receive({ ...base, kind: "opt_out", providerId: "stop-again" });
  await configureMessaging(db, "north", true);
  assert.equal(await dispatchMessage(db), null);
  assert.equal((await submit(5)).statusCode, 409);
  assert.equal((await db.query("SELECT * FROM mail_outbox")).rowCount, 0);
  assert.equal(
    (await db.query("SELECT * FROM messaging_outbox WHERE state='blocked'"))
      .rowCount,
    2,
  );
});
test("expired conversation refuses a new staff reply", async (t) => {
  const { db, call, login } = await staged(t);
  await configureMessaging(db, "north", true);
  const { ticket } = await receiveMessage(
    db,
    "north",
    input,
    () => new Date(Date.now() - 86401000),
  );
  await receiveMessage(db, "north", {
    ...base,
    kind: "opt_in",
    providerId: "yes",
  });
  const reply = await call(
    "POST",
    "/v1/agent/tickets/" + ticket + "/replies",
    await login("agent"),
    { body: "Too late" },
    headers,
  );
  assert.equal(reply.statusCode, 409);
  assert.match(reply.body, /expired/);
});
