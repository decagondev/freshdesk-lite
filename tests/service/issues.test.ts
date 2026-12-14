import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { dispatchIssue, simulatedCreate } from "../../app/connectors/issues.ts";
import { staged } from "./session.ts";
const key = () => ({ "idempotency-key": randomUUID() });
const summary = "Refresh fails on page three";
async function setup(t: TestContext) {
  const s = await staged(t);
  const { login, call } = s;
  const agent = await login("agent"),
    admin = await login("admin"),
    customer = await login();
  const ticket = (
    await call(
      "POST",
      "/v1/me/tickets",
      customer,
      { subject: "Private title", body: "Requester content" },
      key(),
    )
  ).json();
  const path = "/v1/agent/tickets/" + ticket.id;
  const install = (enabled: boolean) =>
    call(
      "POST",
      "/v1/admin/connectors",
      admin,
      { destination: "github", action: "github", enabled },
      key(),
    );
  const send = (body: Record<string, unknown>, user = agent, headers = key()) =>
    call("POST", path + "/escalation", user, body, headers);
  const preview = async () =>
    (await send({ action: "preview", summary })).json().id;
  const confirm = (id: string) => send({ action: "confirm", preview: id });
  const state = async () => (await call("GET", path, agent)).json().escalation;
  return {
    ...s,
    ticket,
    path,
    agent,
    admin,
    customer,
    install,
    send,
    preview,
    confirm,
    state,
  };
}
test("edited preview is agent-specific, version-bound and confirms once even with competing clicks", async (t) => {
  const {
    db,
    send,
    call,
    login,
    ticket,
    path,
    admin,
    customer,
    install,
    preview,
    confirm,
    state,
  } = await setup(t);
  const body = { action: "preview", summary };
  assert.equal((await send(body)).statusCode, 409);
  await install(true);
  assert.equal((await send(body, customer)).statusCode, 403);
  assert.equal(
    (await send(body, await login("agent", "south"))).statusCode,
    404,
  );
  const first = await preview();
  assert.equal(
    (await send({ action: "confirm", preview: first }, admin)).statusCode,
    409,
  );
  assert.equal((await send({ ...body, repository: "other" })).statusCode, 400);
  await call(
    "POST",
    path + "/notes",
    admin,
    { body: "Not for export" },
    { ...key(), "if-match": '"1"' },
  );
  assert.equal((await confirm(first)).statusCode, 409);
  const id = await preview();
  const responses = await Promise.all([confirm(id), confirm(id)]);
  assert.deepEqual(responses.map((r) => r.statusCode).sort(), [200, 409]);
  assert.equal((await state()).state, "queued");
  await Promise.all([dispatchIssue(db), dispatchIssue(db)]);
  const { url } = await state();
  assert.equal((await call("GET", url, admin)).json().summary, summary);
  assert.equal((await call("GET", url, customer)).statusCode, 403);
  assert.equal(
    (await call("GET", url, await login("admin", "south"))).statusCode,
    404,
  );
  assert.equal(
    (await call("GET", "/v1/me/tickets/" + ticket.id, customer)).body.includes(
      "escalation",
    ),
    false,
  );
  assert.equal((await db.query("SELECT * FROM simulated_issues")).rowCount, 1);
  assert.equal((await confirm(id)).statusCode, 409);
});
test("lost acknowledgement holds for reconciliation and no second create is issued", async (t) => {
  const { db, install, preview, confirm, send, state } = await setup(t);
  await install(true);
  const id = await preview();
  await confirm(id);
  const create = simulatedCreate(db);
  assert.equal(
    await dispatchIssue(db, async (candidate) => {
      await create(candidate);
      return "timeout";
    }),
    "uncertain",
  );
  assert.equal(await dispatchIssue(db), null);
  assert.equal((await confirm(id)).statusCode, 409);
  assert.equal((await send({ action: "reconcile" })).json().state, "linked");
  assert.ok((await state()).url);
  assert.equal((await db.query("SELECT * FROM simulated_issues")).rowCount, 1);
});
test("installation denial and absent issue require a fresh review", async (t) => {
  const { db, install, preview, confirm, send, state } = await setup(t);
  await install(true);
  const id = await preview();
  await confirm(id);
  await install(false);
  assert.equal(await dispatchIssue(db), "denied");
  await install(true);
  assert.equal((await confirm(id)).statusCode, 409);
  await confirm(await preview());
  assert.equal(await dispatchIssue(db, async () => "denied"), "denied");
  await confirm(await preview());
  assert.equal(await dispatchIssue(db, async () => "timeout"), "uncertain");
  assert.equal((await send({ action: "reconcile" })).json().state, "absent");
  await confirm(await preview());
  assert.equal(await dispatchIssue(db), "linked");
  assert.ok((await state()).url);
  assert.equal((await db.query("SELECT * FROM simulated_issues")).rowCount, 1);
});
