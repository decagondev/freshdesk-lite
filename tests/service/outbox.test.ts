import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { emailTicket, due } from "./email.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { localSender } from "../../app/mail/simulator.ts";
import { parseMail } from "../../app/mail/provider.ts";

test("atomic enqueue, private exclusion, stable retry after provider commit and actual ID", async (t) => {
  const { db, login, call } = await staged(t);
  const agent = await login("agent");
  const path = "/v1/agent/tickets/" + (await emailTicket(db));
  const write = (mode: string, v: number, body: string) =>
    call(
      "POST",
      path + "/" + mode,
      agent,
      { body },
      { "if-match": '"' + v + '"', "idempotency-key": "step" + v },
    );
  assert.equal((await write("notes", 1, "Private marker")).statusCode, 201);
  assert.equal((await db.query("SELECT * FROM mail_outbox")).rowCount, 0);
  await db.query(
    "ALTER TABLE mail_outbox ADD CONSTRAINT test_failure CHECK (false)",
  );
  const reply = () => write("replies", 2, "Check the billing tab.");
  assert.equal((await reply()).statusCode, 500);
  assert.equal((await db.query("SELECT * FROM messages")).rowCount, 2);
  await db.query("ALTER TABLE mail_outbox DROP CONSTRAINT test_failure");
  assert.equal((await reply()).statusCode, 201);
  assert.equal((await reply()).statusCode, 201);
  const status = async () =>
    (await call("GET", path, agent)).json().messages.at(-1).delivery;
  assert.equal(await status(), "queued");
  const sender = localSender(db);
  const lost = await dispatch(db, {
    async send(key, mail) {
      await sender.send(key, mail);
      throw Error("Restart");
    },
  });
  assert.equal(lost?.state, "uncertain");
  assert.equal(await status(), "uncertain");
  assert.equal(await dispatch(db, sender), null);
  await due(db);
  const results = await Promise.all([
    dispatch(db, localSender(db)),
    dispatch(db, localSender(db)),
  ]);
  assert.equal(results.filter((r) => r?.state === "accepted").length, 1);
  assert.equal(await status(), "accepted");
  const { rows } = await db.query("SELECT * FROM simulated_deliveries");
  assert.equal(rows.length, 1);
  assert.doesNotMatch(rows[0].raw, /Private marker/);
  const mail = await parseMail(rows[0].raw);
  assert.equal(mail.inReplyTo, "<one@north.example>");
  assert.equal(mail.references, mail.inReplyTo);
  const links = await db.query(
    "SELECT * FROM mail_links WHERE internet_id=$1",
    [mail.messageId],
  );
  assert.equal(links.rowCount, 1);
  assert.equal(links.rows[0].internet_id, rows[0].receipt.messageId);
  assert.equal((await db.query("SELECT * FROM mail_outbox")).rowCount, 1);
});
test("an ambiguous delivery outside the retry window stays uncertain", async (t) => {
  const { db, login, call } = await staged(t);
  await call(
    "POST",
    "/v1/agent/tickets/" + (await emailTicket(db)) + "/replies",
    await login("agent"),
    { body: "Hello" },
    { "if-match": '"1"', "idempotency-key": "post" },
  );
  await dispatch(db, {
    async send() {
      throw Error("Interrupted");
    },
  });
  await due(db);
  await db.query(
    "UPDATE mail_outbox SET first_attempt=now()-interval '21 hours'",
  );
  assert.equal(await dispatch(db, localSender(db)), null);
  assert.equal(
    (await db.query("SELECT * FROM simulated_deliveries")).rowCount,
    0,
  );
});
