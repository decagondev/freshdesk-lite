import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { integration } from "./client.ts";
import { files } from "./documents.ts";
import { staged } from "./session.ts";
import {
  prepareReferences,
  deliverReference,
  receive,
  seal,
  type Route,
} from "../../app/integration/delivery.ts";
const path = "/v1/admin/subscriptions";
async function fixture(t: TestContext, scoped = false) {
  const s = await staged(t);
  const { issue, manage } = integration(s);
  const { post } = files(s);
  const admin = await s.login("admin"),
    owner = await s.login();
  const agent = (await s.call("GET", "/v1/me", admin)).json();
  const group = scoped
    ? (
        await post("/v1/agent/groups", admin, {
          action: "create",
          name: "First",
          roster: [{ id: agent.id, lead: true }],
        })
      ).json().id
    : null;
  const client = await issue(admin, ["read"], group);
  const create = async () =>
    (
      await post("/v1/me/tickets", owner, {
        subject: "Private subject",
        body: "Private content",
      })
    ).json().id;
  const subscribe = {
    action: "subscribe",
    kind: "tickets",
    destination: "local-events",
    client_id: client.id,
  };
  const result = await post(path, admin, subscribe);
  assert.equal(result.statusCode, 200, result.body);
  const id = result.json().id;
  const history = async (cookie = admin) =>
    (await s.call("GET", path, cookie)).json();
  const change = async (
    action: string,
    version = 1,
    event_id?: string,
    cookie = admin,
  ) => post(path, cookie, { action, version, id, event_id });
  const due = () => s.db.query("UPDATE change_deliveries SET due=now()");
  const prepare = () => prepareReferences(s.db);
  const receipts = async () =>
    (
      await s.db.query(
        "SELECT * FROM local_change_receipts ORDER BY accepted_at",
      )
    ).rows;
  return {
    ...s,
    group,
    history,
    change,
    due,
    admin,
    client,
    post,
    issue,
    subscribe,
    create,
    prepare,
    receipts,
    manage,
  };
}
test("lost acknowledgement survives rotation, exact replay and receiver reconciliation", async (t) => {
  const { db, change, due, create, history, prepare, receipts } =
    await fixture(t);
  const ticket = await create();
  assert.equal(await prepare(), true);
  assert.equal(await prepare(), false);
  assert.equal(await deliverReference(db, "lost"), "queued");
  const [first] = await receipts();
  assert.equal(first.payload.id, ticket);
  assert.equal(first.key_version, 1);
  assert.doesNotMatch(
    JSON.stringify(first),
    /Private|subject|content|body|email|credential|address/,
  );
  const r: Route = {
    workspace_id: first.workspace_id,
    subscription_id: first.subscription_id,
    key_version: 1,
    destination: "local-events",
  };
  const packet = seal(r, first.payload);
  assert.equal(await receive(db, r, packet), "duplicate");
  assert.equal(
    await receive(db, r, { ...packet, body: packet.body + " " }),
    "rejected",
  );
  assert.equal(
    await receive(db, { ...r, destination: "local-archive" }, packet),
    "rejected",
  );
  assert.equal((await change("rotate")).json().key_version, 2);
  assert.equal(await receive(db, { ...r, key_version: 2 }, packet), "rejected");
  await due();
  assert.equal(await deliverReference(db), "delivered");
  const [event] = (await history()).deliveries;
  assert.equal(event.outcome, "duplicate");
  assert.equal(
    (await change("replay", 2, event.event_id)).json().state,
    "queued",
  );
  assert.equal(await deliverReference(db, "lost"), "queued");
  assert.equal(
    (await change("reconcile", 2, event.event_id)).json().state,
    "delivered",
  );
  assert.equal((await receipts()).length, 1);
  await create();
  await prepare();
  assert.equal(await deliverReference(db), "delivered");
  assert.equal((await receipts())[1].key_version, 2);
});
test("only in-scope changes, including removals, reach a receiver and revoked work cannot resume", async (t) => {
  const s = await fixture(t, true);
  const {
    db,
    history,
    admin,
    client,
    post,
    create,
    prepare,
    change,
    receipts,
    group,
    subscribe,
  } = s;
  const south = await s.login("admin", "south");
  const ticket = await create();
  const other = (
    await post("/v1/me/tickets", await s.login("requester", "south"), {
      subject: "Other",
      body: "Other",
    })
  ).json().id;
  assert.equal(
    (await post(path, admin, { ...subscribe, kind: "contacts" })).statusCode,
    403,
  );
  assert.equal(
    (await post(path, admin, { ...subscribe, destination: "unsupported" }))
      .statusCode,
    400,
  );
  assert.equal(
    (await post(path, await s.login("agent"), subscribe)).statusCode,
    403,
  );
  assert.equal((await post(path, south, subscribe)).statusCode, 404);
  assert.deepEqual((await history(south)).subscriptions, []);
  assert.equal((await change("pause", 1, undefined, south)).statusCode, 409);
  assert.equal(await prepare(), true);
  assert.equal(await deliverReference(db), null);
  const move = async (team: string | null) =>
    db.query("UPDATE tickets SET group_id=$1,version=version+1 WHERE id=$2", [
      team,
      ticket,
    ]);
  await move(group);
  await prepare();
  assert.equal((await change("pause")).json().state, "paused");
  assert.equal(await deliverReference(db), null);
  await move(null);
  assert.equal(await prepare(), false);
  assert.equal((await change("resume", 2)).json().state, "active");
  await prepare();
  assert.equal(await deliverReference(db), "delivered");
  assert.equal(await deliverReference(db), "delivered");
  const data = await receipts();
  assert.deepEqual(
    data.map((r) => r.payload.action),
    ["refresh", "remove"],
  );
  assert.ok(data.every((r) => r.payload.id === ticket));
  assert.ok(!JSON.stringify(data).includes(other));
  await move(group);
  await prepare();
  assert.equal(
    (await s.manage(admin, { action: "revoke", id: client.id, version: 1 }))
      .statusCode,
    200,
  );
  assert.equal(await deliverReference(db), null);
  assert.equal((await history()).deliveries[0].state, "cancelled");
  assert.equal((await history()).subscriptions[0].state, "removed");
  assert.equal((await change("resume", 4)).statusCode, 409);
});
test("outage enters review, missing receipt safely requeues and removal cancels pending work", async (t) => {
  const { db, change, create, due, history, prepare, receipts } =
    await fixture(t);
  await create();
  await prepare();
  for (const state of ["queued", "queued", "review"]) {
    assert.equal(await deliverReference(db, "offline"), state);
    await due();
  }
  const event = (await history()).deliveries[0];
  assert.equal(event.attempts, 3);
  assert.equal(
    (await change("reconcile", 1, event.event_id)).json().state,
    "queued",
  );
  assert.deepEqual(
    (await Promise.all([deliverReference(db), deliverReference(db)])).sort(),
    ["delivered", null],
  );
  assert.equal((await receipts()).length, 1);
  await create();
  await prepare();
  assert.equal((await change("remove")).json().state, "removed");
  assert.equal((await change("replay", 2, event.event_id)).statusCode, 409);
  assert.equal(await deliverReference(db), null);
  assert.equal((await history()).deliveries[0].state, "cancelled");
});
