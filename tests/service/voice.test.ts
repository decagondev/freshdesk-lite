import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { staged } from "./session.ts";
import { configureVoice, receiveCall } from "../../app/voice.ts";
const path = "/v1/agent/voice";
const key = () => ({ "idempotency-key": randomUUID() });
const event = {
  call: "demo1",
  state: "missed",
  at: "2026-12-01T04:00:00.000Z",
  audio: "FORBIDDEN_AUDIO",
  transcript: "FORBIDDEN_TEXT",
  phone: "FORBIDDEN_NUMBER",
};
const details = {
  outcome: "missed",
  phone: null,
  reference: null,
  confirmed: false,
  callback: "2030-12-04T10:00:00.000Z",
  summary: "Review follow-up",
};
const confirm = { call: event.call, accept: true, details };
test("labelled provider replays converge to one outcome, drop extra fields and never schedule automatically", async (t) => {
  const { db, call, login } = await staged(t);
  const staff = await login("agent");
  assert.equal(await receiveCall(db, "north", event), "disabled");
  await configureVoice(db, "north", true);
  const cases = JSON.parse(readFileSync("evals/voice.json", "utf8")) as [
    string[],
    string,
  ][];
  for (const [i, [sequence, expected]] of cases.entries()) {
    const id = "voice" + i;
    for (const state of sequence)
      await receiveCall(db, "north", { ...event, call: id, state });
    const rows = await db.query(
      "SELECT * FROM voice_calls WHERE provider_call=$1",
      [id],
    );
    assert.equal(rows.rowCount, 1);
    assert.equal(rows.rows[0].state, expected);
    assert.doesNotMatch(JSON.stringify(rows.rows), /FORBIDDEN/);
  }
  assert.equal((await call("GET", path, staff)).json().length, 1);
  assert.equal((await db.query("SELECT * FROM call_entries")).rowCount, 0);
  assert.equal((await db.query("SELECT * FROM tickets")).rowCount, 0);
  assert.doesNotMatch(
    JSON.stringify((await db.query("SELECT * FROM audit_events")).rows),
    /FORBIDDEN/,
  );
});
test("two staff race to confirm, retries and late completion preserve the single callback and disable retains work", async (t) => {
  const { db, call, login } = await staged(t);
  const staff = await login("agent"),
    admin = await login("admin"),
    other = await login("agent", "south");
  await configureVoice(db, "north", true);
  await receiveCall(db, "north", event);
  const post = (who: string, input: object = confirm, headers = key()) =>
    call("POST", path, who, { ...input }, headers);
  assert.equal((await post(other)).statusCode, 409);
  assert.equal((await post(await login())).statusCode, 403);
  assert.equal(
    (await post(staff, { ...confirm, accept: false })).statusCode,
    400,
  );
  assert.equal(
    (await post(staff, { ...confirm, details: { ...details, callback: null } }))
      .statusCode,
    400,
  );
  const keys = [key(), key()],
    users = [staff, admin];
  const results = await Promise.all(
    users.map((user, i) => post(user, confirm, keys[i])),
  );
  assert.deepEqual(results.map((x) => x.statusCode).sort(), [200, 409]);
  const winner = results.findIndex((r) => r.statusCode === 200);
  assert.deepEqual(
    (await post(users[winner], confirm, keys[winner])).json(),
    results[winner].json(),
  );
  assert.equal(
    await receiveCall(db, "north", { ...event, state: "completed" }),
    "completed",
  );
  assert.equal(await receiveCall(db, "north", event), "ignored");
  await configureVoice(db, "north", false);
  assert.equal(
    await receiveCall(db, "north", { ...event, call: "new" }),
    "disabled",
  );
  assert.deepEqual((await call("GET", path, staff)).json(), []);
  const entries = (await call("GET", "/v1/agent/calls", staff)).json();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].provider_state, "completed");
  assert.equal(entries[0].completed_at, null);
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE event='voice.confirmed'"))
      .rowCount,
    1,
  );
  assert.equal((await db.query("SELECT * FROM tickets")).rowCount, 1);
});
test("provider completion before confirmation retires review without a ticket", async (t) => {
  const { db, call, login } = await staged(t);
  await configureVoice(db, "north", true);
  await receiveCall(db, "north", event);
  await receiveCall(db, "north", { ...event, state: "completed" });
  assert.equal(
    (await call("POST", path, await login("agent"), confirm, key())).statusCode,
    409,
  );
  assert.equal((await db.query("SELECT * FROM call_entries")).rowCount, 0);
});
