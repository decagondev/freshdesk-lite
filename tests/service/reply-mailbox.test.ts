import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { staged } from "./session.ts";
import { inbound } from "./mailbox-fixture.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { localSender } from "../../app/mail/simulator.ts";
import { parseMail } from "../../app/mail/provider.ts";
import { dispatchNotice } from "../../app/notifications.ts";

const examples = JSON.parse(readFileSync("evals/mailboxes.json", "utf8")) as {
  inbox: string;
  delivered: string;
  sender: string;
  reply: string;
}[];
test("Same sender, subject and message ID remain isolated across inboxes, transfer and retry", async (t) => {
  const s = await staged(t);
  const { db, login, call } = s;
  const admin = await login("admin"),
    agent = await login("agent"),
    other = await login("agent", "south");
  const staff = (await call("GET", "/v1/me", agent)).json().id;
  const boxes = "/v1/admin/mailboxes";
  const post = (body: Record<string, unknown>, key: string) =>
    call("POST", boxes, admin, body, { "idempotency-key": key });
  const id = "<same@customer.example>";
  const tickets = new Map<string, string>();
  const updates = await call(
    "POST",
    "/v1/admin/notifications",
    admin,
    { enabled: true },
    { "idempotency-key": "updates" },
  );
  assert.equal(updates.statusCode, 200);
  for (const ex of examples) {
    const res = await post(
      {
        action: "register",
        address: ex.inbox,
        aliases: [ex.delivered],
        sender: ex.sender,
        group_id: null,
      },
      ex.inbox.split("@")[0],
    );
    assert.equal(res.statusCode, 200, res.body);
    const source = await inbound(s, ex.delivered, { id });
    const received = await source.process();
    assert.ok(received?.ticketId);
    const ticket = received.ticketId;
    tickets.set(ex.inbox, ticket);
    const path = "/v1/agent/tickets/" + ticket;
    const transfer = await call(
      "PATCH",
      path,
      admin,
      { assignee_id: staff },
      { "if-match": '"1"', "idempotency-key": "assign" },
    );
    assert.equal(transfer.statusCode, 200, transfer.body);
    const data = (await call("GET", path, agent)).json();
    assert.equal(data.mailbox, ex.inbox);
    assert.equal(data.reply_identity.sender, ex.sender);
    const reply = (cookie: string) =>
      call(
        "POST",
        path + "/replies",
        cookie,
        { body: ex.reply },
        { "idempotency-key": "reply", "if-match": '"2"' },
      );
    assert.equal((await reply(other)).statusCode, 404);
    for (let n = 0; n < 2; n++)
      assert.equal((await reply(agent)).statusCode, 201);
    assert.equal((await source.emit()).statusCode, 202);
  }
  assert.equal(new Set(tickets.values()).size, 2);
  const a = examples[0],
    b = examples[1];
  const pause = (active: boolean, version: number) =>
    post(
      { action: "update", address: a.inbox, version, active, group_id: null },
      "pause" + version,
    );
  assert.equal((await pause(false, 1)).statusCode, 200);
  const send = () => dispatch(db, localSender(db));
  assert.equal((await send())?.state, "accepted");
  assert.equal(await send(), null);
  assert.equal((await dispatchNotice(db))?.state, "accepted");
  assert.equal(await dispatchNotice(db), null);
  const saved = async () =>
    (await db.query("SELECT payload,raw FROM simulated_deliveries")).rows;
  assert.ok((await saved()).every((r) => r.payload.from === b.sender));
  assert.equal(
    (
      await db.query("SELECT attempts FROM mail_outbox WHERE mailbox=$1", [
        a.inbox,
      ])
    ).rows[0].attempts,
    0,
  );
  const blocked = await call(
    "POST",
    "/v1/agent/tickets/" + tickets.get(a.inbox) + "/replies",
    agent,
    { body: "Blocked" },
    { "if-match": '"3"', "idempotency-key": "blocked" },
  );
  assert.equal(blocked.statusCode, 409);
  assert.equal((await pause(true, 2)).statusCode, 200);
  assert.equal((await send())?.state, "accepted");
  assert.equal((await dispatchNotice(db))?.state, "accepted");
  assert.equal(await send(), null);
  const deliveries = await saved();
  assert.equal(deliveries.length, 4);
  for (const ex of examples) {
    const reply = deliveries.find((r) => r.payload.text === ex.reply);
    const parsed = await parseMail(reply!.raw);
    assert.equal(parsed.from?.address, ex.sender);
    assert.equal(parsed.replyTo?.[0].address, ex.sender);
    assert.equal(parsed.inReplyTo, id);
    assert.equal(parsed.references, id);
    const follow = await inbound(s, ex.sender, {
      headers: ["In-Reply-To: " + parsed.messageId],
    });
    assert.equal((await follow.process())?.ticketId, tickets.get(ex.inbox));
  }
});
