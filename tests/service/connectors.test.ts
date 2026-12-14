import { test } from "node:test";
import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { consume, sign, type Provider } from "../../app/connectors/events.ts";
import { dispatch } from "../../app/connectors/worker.ts";
const key = () => ({ "idempotency-key": randomUUID() });
const path = "/v1/admin/connectors",
  destination = "local-events";
async function fixture(t: import("node:test").TestContext) {
  const { db, call, login } = await staged(t);
  const admin = await login("admin"),
    requester = await login();
  const manage = (action: string, other = {}, headers = key(), who = admin) =>
    call("POST", path, who, { destination, action, ...other }, headers);
  const history = async (who = admin) =>
    (await call("GET", path, who)).json().jobs;
  const create = async () => {
    const res = await call(
      "POST",
      "/v1/me/tickets",
      requester,
      { subject: "Private subject", body: "Do not send" },
      key(),
    );
    assert.equal(res.statusCode, 201);
    return res.json();
  };
  const due = () => db.query("UPDATE connector_jobs SET due=now()");
  return { db, call, login, manage, history, create, admin, due };
}
test("signed event contract excludes customer fields and duplicate after lost acknowledgement has one effect", async (t) => {
  const { db, manage, create, due, history, login } = await fixture(t);
  await create();
  assert.deepEqual(await history(), []);
  assert.equal(
    (await manage("enable", { destination: "outside" })).statusCode,
    400,
  );
  assert.equal(
    (await manage("enable", {}, key(), await login("agent"))).statusCode,
    403,
  );
  assert.equal((await manage("enable")).statusCode, 200);
  const ticket = await create();
  const secret = randomBytes(32);
  let calls = 0;
  const consumer: Provider = async (job) => {
    calls++;
    const envelope = sign(job, secret);
    const event = JSON.parse(envelope.body);
    assert.deepEqual(event, {
      ticket: ticket.number,
      event_id: job.event_id,
      type: "ticket.created.v1",
      occurred_at: job.occurred_at.toISOString(),
    });
    const receive = (body: string) =>
      consume(db, job.workspace_id, job.destination, secret, {
        ...envelope,
        body,
      });
    assert.equal(await receive(envelope.body + " "), "rejected");
    const result = await receive(envelope.body);
    assert.equal(result, calls === 1 ? "accepted" : "duplicate");
    return calls === 1 ? "timeout" : result;
  };
  assert.equal(await dispatch(db, consumer), "queued");
  assert.equal(await dispatch(db, consumer), null);
  await due();
  assert.equal(await dispatch(db, consumer), "delivered");
  assert.equal(calls, 2);
  assert.equal((await history())[0].outcome, "duplicate");
  assert.equal(
    (await db.query("SELECT * FROM simulated_receipts")).rowCount,
    1,
  );
  assert.deepEqual(await history(await login("admin", "south")), []);
});
test("timeouts stop at three, replay requires active destination and is audited once", async (t) => {
  const { db, manage, create, due, history, login } = await fixture(t);
  await manage("enable");
  await create();
  for (const state of ["queued", "queued", "review"]) {
    await due();
    assert.equal(await dispatch(db, () => new Promise(() => {}), 10), state);
  }
  await due();
  assert.equal(await dispatch(db), null);
  const [job] = await history();
  assert.equal(job.attempts, 3);
  const target = { event_id: job.event_id };
  await manage("pause");
  assert.equal((await manage("replay", target)).statusCode, 409);
  await manage("enable");
  assert.equal(
    (await manage("replay", target, key(), await login("admin", "south")))
      .statusCode,
    409,
  );
  const retry = key();
  for (let n = 0; n < 2; n++)
    assert.equal((await manage("replay", target, retry)).statusCode, 200);
  assert.equal(
    (
      await db.query(
        "SELECT * FROM audit_events WHERE event='connector.replay' AND target_id=$1",
        [job.event_id],
      )
    ).rowCount,
    1,
  );
  assert.equal(await dispatch(db), "delivered");
  assert.equal((await history())[0].replays, 1);
});
test("pause isolates a destination and removal cancels its backlog even after re-enabling", async (t) => {
  const { db, manage, create, history } = await fixture(t);
  await manage("enable");
  await manage("enable", { destination: "local-archive" });
  await create();
  await manage("pause");
  await create();
  assert.equal(await dispatch(db), "delivered");
  assert.equal(await dispatch(db), "delivered");
  assert.equal(await dispatch(db), null);
  await manage("remove");
  await manage("enable");
  assert.equal(await dispatch(db), null);
  const jobs = await history();
  assert.equal(jobs.length, 3);
  assert.equal(
    jobs.find((j: { destination: string }) => j.destination === destination)
      .state,
    "cancelled",
  );
});
test("worker lease excludes concurrent delivery, stale response cannot undo removal", async (t) => {
  const { db, manage, create, history } = await fixture(t);
  await manage("enable");
  await create();
  let nested: string | null | undefined;
  const state = await dispatch(db, async () => {
    nested = await dispatch(db);
    await manage("remove");
    return "accepted";
  });
  assert.equal(nested, null);
  assert.equal(state, "stopped");
  assert.equal((await history())[0].state, "cancelled");
});
