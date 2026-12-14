import { test, type TestContext } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { dispatch } from "../../app/connectors/worker.ts";
import { slack, alert, simulateSlack } from "../../app/connectors/slack.ts";
const key = (version = 1) => ({
  "idempotency-key": randomUUID(),
  "if-match": '"' + version + '"',
});
async function setup(t: TestContext) {
  const s = await staged(t);
  const { call, login } = s;
  const admin = await login("admin"),
    customer = await login();
  const path = "/v1/admin/connectors";
  const manage = (channel: string | null) =>
    call(
      "POST",
      path,
      admin,
      { destination: slack, action: "slack", channel },
      key(),
    );
  const create = async () =>
    (
      await call(
        "POST",
        "/v1/me/tickets",
        customer,
        { subject: "Customer name", body: "Private record" },
        key(),
      )
    ).json();
  const update = (id: string, priority = "urgent", version = 1) =>
    call("PATCH", "/v1/agent/tickets/" + id, admin, { priority }, key(version));
  const jobs = async () => (await call("GET", path, admin)).json().jobs;
  const reconcile = (event_id: string) =>
    call(
      "POST",
      path,
      admin,
      { destination: slack, action: "reconcile", event_id },
      key(),
    );
  return { ...s, admin, customer, manage, create, update, jobs, reconcile };
}
test("only one urgent transition posts a minimal staff link, off cancels pending alerts", async (t) => {
  const { db, admin, customer, call, manage, create, update, jobs } =
    await setup(t);
  const prior = await create();
  assert.equal((await update(prior.id)).statusCode, 200);
  assert.deepEqual(await jobs(), []);
  assert.equal((await manage("#unknown")).statusCode, 400);
  assert.equal((await manage("#support")).statusCode, 200);
  const ticket = await create();
  assert.deepEqual(await jobs(), []);
  assert.equal((await update(ticket.id)).statusCode, 200);
  const url = "/v1/agent/tickets/" + ticket.id;
  assert.equal(
    (
      await call(
        "POST",
        url + "/notes",
        admin,
        { body: "Private note" },
        key(2),
      )
    ).statusCode,
    201,
  );
  assert.equal((await call("GET", url, customer)).statusCode, 403);
  assert.equal(await dispatch(db), "delivered");
  const [receipt] = (await db.query("SELECT payload FROM simulated_receipts"))
    .rows;
  assert.deepEqual(receipt.payload, {
    reference: ticket.number,
    priority: "urgent",
    channel: "#support",
    link:
      "http://127.0.0.1:" +
      (process.env.DESK_PORT || 4190) +
      "/?ticket=" +
      ticket.id,
  });
  await update(ticket.id, "normal", 3);
  await update(ticket.id, "urgent", 4);
  assert.equal((await jobs()).length, 1);
  await update((await create()).id);
  await manage(null);
  assert.equal(await dispatch(db), null);
  assert.equal((await jobs())[0].state, "cancelled");
});
test("routed urgent creation, ambiguous timeout and rejection require explicit reconciliation", async (t) => {
  const { db, call, admin, manage, create, jobs, reconcile } = await setup(t);
  await manage("#triage");
  const rule = {
    enabled: true,
    contains: "Customer",
    mailbox: null,
    priority: "urgent",
    assignee: null,
    name: "Test",
  };
  await call(
    "POST",
    "/v1/admin/routing",
    admin,
    { version: 0, config: { enabled: true, rules: [rule] } },
    key(),
  );
  await create();
  assert.equal(
    await dispatch(db, async (job) => {
      await simulateSlack(db, job);
      return "timeout";
    }),
    "review",
  );
  assert.equal(await dispatch(db), null);
  const [j] = await jobs();
  assert.equal((await reconcile(j.event_id)).json().state, "delivered");
  assert.equal(await dispatch(db), null);
  await create();
  assert.equal(
    await dispatch(db, async (job) =>
      alert(job).channel === "#triage" ? "rejected" : "accepted",
    ),
    "review",
  );
  const [rejected] = await jobs();
  assert.equal(rejected.outcome, "rejected");
  assert.equal((await reconcile(rejected.event_id)).json().state, "queued");
  assert.equal(await dispatch(db), "delivered");
  assert.equal(
    (await db.query("SELECT * FROM simulated_receipts")).rowCount,
    2,
  );
});
test("expired Slack leases cannot cause an automatic second attempt or leak into another channel", async (t) => {
  const { db, manage, update, create, jobs } = await setup(t);
  await manage("#support");
  await update((await create()).id);
  await db.query(
    "UPDATE connector_jobs SET state='leased',lease=gen_random_uuid(),attempts=1,due=now()",
  );
  assert.equal(await dispatch(db), "review");
  assert.equal((await jobs())[0].attempts, 1);
  await manage("#triage");
  assert.equal((await jobs())[0].state, "cancelled");
  assert.equal(await dispatch(db), null);
});
