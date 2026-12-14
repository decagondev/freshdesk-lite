import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { inbound } from "./mailbox-fixture.ts";
import { due, emailTicket } from "./email.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { localSender } from "../../app/mail/simulator.ts";
import { mailbox, parseMail } from "../../app/mail/provider.ts";

const golden = JSON.parse(readFileSync("evals/mail-audience.json", "utf8"));
test("only an explicitly approved audience receives the immutable reply across partial acceptance", async (t) => {
  const s = await staged(t);
  const { db, login, call } = s;
  const agent = await login("agent"),
    other = await login("agent", "south"),
    admin = await login("admin");
  const ticket = (await (
    await inbound(s, mailbox, {
      from: golden.envelopes[0],
      headers: ["Cc: removed@north.example", "Bcc: hidden@north.example"],
    })
  ).process())!.ticketId;
  const path = "/v1/agent/tickets/" + ticket;
  const write = (
    route: string,
    payload: Record<string, unknown>,
    actor = agent,
    key: string = randomUUID(),
    version = 2,
  ) =>
    call("POST", path + "/" + route, actor, payload, {
      "if-match": '"' + version + '"',
      "idempotency-key": key,
    });
  assert.equal(
    (await write("notes", { body: "PRIVATE" }, agent, "note", 1)).statusCode,
    201,
  );
  await db.query(
    "INSERT INTO mail_suppression(workspace_id,recipient,reason) SELECT id,$1,'bounce' FROM workspaces WHERE slug='north'",
    [golden.suppressed],
  );
  const body = "Here is the update.";
  const input = { body, cc: golden.requested };
  assert.equal((await write("audience", input, other)).statusCode, 404);
  assert.equal((await write("audience", input, await login())).statusCode, 403);
  assert.equal(
    (await write("audience", { body, cc: Array(11).fill("x@north.example") }))
      .statusCode,
    400,
  );
  assert.equal((await write("replies", input)).statusCode, 400);
  const { approval, to, excluded } = (await write("audience", input)).json();
  assert.equal(to, golden.envelopes[0]);
  assert.deepEqual(excluded, golden.excluded);
  assert.deepEqual(approval.cc, golden.cc);
  const request = { body, approval };
  assert.equal((await write("notes", request)).statusCode, 400);
  assert.equal((await write("replies", request, admin)).statusCode, 409);
  assert.equal(
    (await write("replies", { body: "edited", approval })).statusCode,
    409,
  );
  assert.equal(
    (await write("replies", { body, approval: { ...approval, cc: [] } }))
      .statusCode,
    409,
  );
  assert.equal((await db.query("SELECT * FROM mail_outbox")).rowCount, 0);
  const send = () => write("replies", request, agent, "confirmed");
  const res = await send();
  assert.equal(res.statusCode, 201, res.body);
  await assert.rejects(
    db.query("UPDATE mail_outbox SET payload='{}'"),
    /immutable/,
  );
  const provider = localSender(db);
  assert.equal((await dispatch(db, provider))?.state, "accepted");
  assert.equal(
    (
      await dispatch(db, {
        async send(key, payload) {
          await provider.send(key, payload);
          throw Error("lost acknowledgement");
        },
      })
    )?.state,
    "uncertain",
  );
  assert.deepEqual((await send()).json(), res.json());
  assert.equal((await dispatch(db, provider))?.state, "accepted");
  await due(db);
  assert.equal((await dispatch(db, localSender(db)))?.state, "accepted");
  assert.equal(await dispatch(db, provider), null);
  const { rows } = await db.query(
    "SELECT d.payload,d.raw,o.attempts FROM simulated_deliveries d JOIN mail_outbox o ON o.id::text=d.send_key ORDER BY o.copy_index",
  );
  assert.deepEqual(
    rows.map((r) => r.payload.to),
    golden.envelopes,
  );
  assert.deepEqual(
    rows.map((r) => r.attempts),
    golden.attemptsAfterRecovery,
  );
  for (const row of rows) {
    assert.doesNotMatch(row.raw, /hidden@|removed@|stop@|PRIVATE/);
    const mail = await parseMail(row.raw);
    assert.equal(mail.to?.[0]?.address, to);
    assert.deepEqual(
      mail.cc?.map((r) => r.address),
      golden.cc,
    );
    if (row.payload.to !== to) assert.equal(mail.references, undefined);
  }
  const messages = (await call("GET", path, agent)).json().messages;
  assert.equal(messages.length, 3);
  assert.deepEqual(
    messages.at(-1).copies,
    golden.cc.map((address: string) => ({ address, state: "accepted" })),
  );
});
test("recheck suppression at approval and per envelope during dispatch", async (t) => {
  const { db, login, call } = await staged(t);
  const agent = await login("agent");
  const path = "/v1/agent/tickets/" + (await emailTicket(db));
  const body = "News",
    cc = golden.cc;
  const post = (route: string, data: Record<string, unknown>) =>
    call(
      "POST",
      path + "/" + route,
      agent,
      { body, ...data },
      { "if-match": '"1"', "idempotency-key": randomUUID() },
    );
  const preview = async () => (await post("audience", { cc })).json().approval;
  const block = (recipient: string) =>
    db.query(
      "INSERT INTO mail_suppression(workspace_id,recipient,reason) SELECT id,$1,'bounce' FROM workspaces WHERE slug='north'",
      [recipient],
    );
  const approval = await preview();
  await block(cc[0]);
  assert.equal((await post("replies", { approval })).statusCode, 409);
  assert.equal(
    (await post("replies", { approval: await preview() })).statusCode,
    201,
  );
  await block(cc[1]);
  const sender = localSender(db);
  assert.equal((await dispatch(db, sender))?.state, "accepted");
  assert.equal((await dispatch(db, sender))?.state, "suppressed");
  assert.equal(
    (await db.query("SELECT * FROM simulated_deliveries")).rowCount,
    1,
  );
});
