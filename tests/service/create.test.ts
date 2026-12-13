import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";

const url = "/v1/me/tickets";
const draft = { subject: "  Invoice needed ", body: "For November." };
const key = { "idempotency-key": "first-1" };

test("concurrent retries share a ticket, first public message and audit event", async (t) => {
  const { db, login, call } = await staged(t);
  const cookie = await login();
  const create = () => call("POST", url, cookie, draft, key);
  const results = await Promise.all([create(), create()]);
  assert.ok(results.every((r) => r.statusCode === 201));
  assert.deepEqual(results[0].json(), results[1].json());
  const { id, number } = results[0].json();
  assert.equal(number, 1);
  const { rows } = await db.query(
    `SELECT subject,status,assignee_id,priority,source,seq,body,visibility
 FROM tickets t JOIN messages m ON (t.workspace_id,t.id)=(m.workspace_id,m.ticket_id)
 WHERE t.id=$1 AND m.author_id=t.requester_id`,
    [id],
  );
  assert.deepEqual(rows, [
    {
      subject: "Invoice needed",
      status: "open",
      assignee_id: null,
      priority: "normal",
      source: "portal",
      seq: 1,
      body: draft.body,
      visibility: "public",
    },
  ]);
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE event='ticket.created'"))
      .rowCount,
    1,
  );
  assert.equal(
    (await call("POST", url, cookie, { ...draft, body: "different" }, key))
      .statusCode,
    409,
  );
  assert.equal(
    (
      await call("POST", url, await login("requester", "south"), draft, key)
    ).json().number,
    1,
  );
  assert.equal(
    (
      await call("POST", url, cookie, draft, { "idempotency-key": "second" })
    ).json().number,
    2,
  );
});
test("message insertion failure rolls back ticket, reference, event and retry receipt", async (t) => {
  const { db, login, call } = await staged(t);
  const session = await login();
  await db.query(
    "ALTER TABLE messages ADD CONSTRAINT test_failure CHECK (body<>'For November.')",
  );
  assert.equal((await call("POST", url, session, draft, key)).statusCode, 500);
  for (const table of ["tickets", "messages", "receipts"])
    assert.equal((await db.query("SELECT * FROM " + table)).rowCount, 0);
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE event='ticket.created'"))
      .rowCount,
    0,
  );
  await db.query("ALTER TABLE messages DROP CONSTRAINT test_failure");
  assert.equal((await call("POST", url, session, draft, key)).json().number, 1);
});
test("only a requester can create a valid request for themselves", async (t) => {
  const { call, login } = await staged(t);
  assert.equal(
    (await call("POST", url, await login("agent"), draft, key)).statusCode,
    403,
  );
  const cookie = await login();
  for (const changes of [
    { subject: " " },
    { body: " " },
    { body: "x".repeat(10001) },
    { subject: "x\ny" },
    { requester_id: "other" },
  ]) {
    assert.equal(
      (await call("POST", url, cookie, { ...draft, ...changes }, key))
        .statusCode,
      400,
    );
  }
  assert.equal((await call("POST", url, cookie, draft)).statusCode, 400);
});
