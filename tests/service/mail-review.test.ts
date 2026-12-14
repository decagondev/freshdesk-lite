import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { held, emailTicket } from "./email.ts";
import { signature } from "../../app/mail/events.ts";
import { mailbox } from "../../app/mail/provider.ts";
import { localSender } from "../../app/mail/simulator.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { fetchNext, localReader, extract } from "../../app/mail/inbound.ts";
import { threadNext } from "../../app/mail/threading.ts";

const url = "/v1/admin/mail";
const key = () => ({ "idempotency-key": randomUUID() });
test("mail review enforces permission, reason and match identity with no reply", async (t) => {
  const { db, call, login } = await staged(t);
  const admin = await login("admin"),
    agent = await login("agent"),
    foreign = await login("admin", "south");
  await emailTicket(db);
  const id = await held(db);
  const other = await held(db, "other@north.example");
  const missing = await held(db, null);
  const review = (
    item: string,
    action: string,
    who = admin,
    reason = "Operator checked",
  ) =>
    call(
      "POST",
      url + "/" + item + "/review",
      who,
      { action, reason, ...(action === "match" ? { reference: 1 } : {}) },
      key(),
    );
  assert.equal((await call("GET", url, agent)).statusCode, 403);
  assert.equal((await review(id, "dismiss", agent)).statusCode, 403);
  assert.equal((await review(id, "dismiss", foreign)).statusCode, 404);
  assert.equal((await review(id, "dismiss", admin, " ")).statusCode, 400);
  assert.equal((await review(other, "match")).statusCode, 409);
  assert.equal((await review(missing, "new")).statusCode, 409);
  assert.equal((await review(id, "match")).statusCode, 200);
  assert.equal((await review(id, "match")).statusCode, 409);
  assert.equal((await review(other, "new")).statusCode, 200);
  assert.equal((await review(missing, "dismiss")).statusCode, 200);
  for (const [table, n] of Object.entries({
    tickets: 2,
    messages: 3,
    mail_reviews: 3,
    mail_outbox: 0,
  }))
    assert.equal((await db.query("SELECT * FROM " + table)).rowCount, n);
  assert.equal(
    (
      await db.query(
        "SELECT * FROM audit_events WHERE event LIKE 'mail.review_%'",
      )
    ).rowCount,
    3,
  );
});
test("pause through outage, revert simulated routing, replay and resume once", async (t) => {
  const { db, app, call, login, localMailKey } = await staged(t);
  const admin = await login("admin");
  const sender = localSender(db);
  const control = async (setting: string, enabled: boolean) =>
    assert.equal(
      (await call("POST", url + "/control", admin, { setting, enabled }, key()))
        .statusCode,
      200,
    );
  const id = await emailTicket(db);
  await control("paused", true);
  await control("routing", false);
  const payload = JSON.stringify({
    account: "local",
    eventId: "sim-event",
    providerId: "second",
    recipient: mailbox,
  });
  const emit = () =>
    app.inject({
      method: "POST",
      url: "/v1/local/inbound",
      payload,
      headers: {
        "content-type": "application/json",
        "x-local-signature": signature(localMailKey, Buffer.from(payload)),
      },
    });
  assert.equal((await emit()).statusCode, 503);
  assert.equal((await db.query("SELECT * FROM mail_events")).rowCount, 0);
  await control("routing", true);
  assert.equal((await emit()).statusCode, 202);
  await fetchNext(db, localReader(db));
  await call(
    "POST",
    "/v1/agent/tickets/" + id + "/replies",
    admin,
    { body: "Statement attached separately" },
    { ...key(), "if-match": '"1"' },
  );
  const metrics = (await call("GET", url, admin)).json();
  assert.equal(metrics.failures, 1);
  assert.equal(metrics.paused, true);
  assert.ok(metrics.age >= 0);
  assert.equal(await dispatch(db, sender), null);
  assert.equal((await emit()).statusCode, 202);
  await control("paused", false);
  assert.equal((await dispatch(db, sender))?.state, "accepted");
  await control("paused", true);
  await control("paused", false);
  assert.equal(await dispatch(db, sender), null);
  assert.equal(
    (await db.query("SELECT * FROM simulated_deliveries")).rowCount,
    1,
  );
  const parents = Array.from(
    { length: 40 },
    (_, i) => "<old" + i + "@north.example>",
  ).join(" ");
  const raw = [
    "From: maya@north.example",
    "To: " + mailbox,
    "Message-ID: <two@north.example>",
    "References: " + parents + " <one@north.example>",
    "Subject: Changed subject",
    "Content-Type: text/html; charset=UTF-8",
    "",
    '<p>New detail</p><script>ignored</script><img src="https://test.example/track">',
  ].join("\r\n");
  const receipt = {
    providerId: "second",
    recipient: mailbox,
    raw,
    evidence: {
      verifiedAddress: "maya@north.example",
      forwarded: false,
      aligned: true,
    },
  };
  assert.equal((await extract(receipt)).content?.text, "New detail");
  await db.query(
    "INSERT INTO simulated_provider_mail(provider_id,payload) VALUES('second',$1)",
    [receipt],
  );
  await db.query("UPDATE inbound_mail SET next_attempt=now()");
  await fetchNext(db, localReader(db));
  assert.equal((await threadNext(db))?.ticketId, id);
});
