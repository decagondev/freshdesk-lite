import { test } from "node:test";
import { strict as assert } from "node:assert";
import { staged } from "./session.ts";
import { presetDesk } from "./presets.ts";
test("presets rehearse requirements and reject stale templates before a single silent update", async (t) => {
  const s = await staged(t);
  const {
    admin,
    agent,
    post,
    path,
    snippet,
    saved,
    toggle,
    edit,
    actions,
    create,
  } = await presetDesk(s);
  const get = async () => (await s.call("GET", path, agent)).json();
  assert.equal((await edit(create, admin)).statusCode, 409);
  await toggle(true);
  assert.equal((await edit(create)).statusCode, 403);
  assert.equal(
    (await edit({ ...create, actions: { ...actions, send: true } }, admin))
      .statusCode,
    400,
  );
  assert.equal(
    (await edit(create, await s.login("admin", "south"))).statusCode,
    404,
  );
  const invalid = (
    await edit({ ...create, actions: { status: "resolved" } }, admin)
  ).json();
  const missing = await edit({ id: invalid.id, action: "preview", version: 1 });
  assert.equal(missing.statusCode, 422, missing.body);
  assert.ok(missing.json().fieldErrors[actions.answer.field]);
  const { id } = (await edit(create, admin)).json();
  const preview = () => edit({ action: "preview", id, version: 1 });
  const apply = (
    review: Record<string, unknown>,
    key?: string,
    cookie = agent,
  ) => edit({ action: "apply", ...review }, cookie, key);
  assert.equal(
    (
      await post("/v1/admin/connectors", admin, {
        destination: "slack-urgent",
        action: "slack",
        channel: "#support",
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (
      await post("/v1/admin/surveys", admin, {
        revision: 0,
        enabled: true,
        days: 7,
      })
    ).statusCode,
    200,
  );
  await s.db.query(
    "UPDATE workspaces SET customer_updates=true WHERE slug='north'",
  );
  const before = await preview();
  assert.equal(before.statusCode, 200, before.body);
  assert.equal(before.json().plan.text, "Hi Maya, ticket 1.");
  assert.equal((await get()).version, 1);
  for (const table of [
    "ticket_changes",
    "answer_changes",
    "ticket_answers",
    "notification_events",
    "surveys",
    "connector_jobs",
  ])
    assert.equal(
      (await s.db.query("SELECT * FROM " + table)).rowCount,
      0,
      table,
    );
  const stale = before.json().review;
  assert.equal((await apply(stale, undefined, admin)).statusCode, 409);
  assert.equal(
    (
      await post("/v1/agent/snippets", admin, {
        ...saved,
        ...snippet,
        body: "Updated",
        action: "update",
      })
    ).statusCode,
    200,
  );
  assert.equal((await apply(stale)).statusCode, 409);
  assert.equal((await get()).version, 1);
  const next = (await preview()).json();
  assert.equal(next.plan.text, "Updated");
  const result = await apply(next.review, "one");
  assert.equal(result.statusCode, 200, result.body);
  assert.deepEqual((await apply(next.review, "one")).json(), result.json());
  assert.equal((await apply(next.review)).statusCode, 412);
  const now = await get();
  assert.equal(now.version, 2);
  assert.equal(now.status, "resolved");
  assert.equal(now.priority, "urgent");
  assert.equal(now.messages.length, 1);
  assert.equal(
    now.fields.find((f: { id: string }) => f.id === actions.answer.field).value,
    true,
  );
  for (const table of [
    "mail_outbox",
    "notification_events",
    "notification_outbox",
    "surveys",
    "connector_jobs",
  ])
    assert.equal(
      (await s.db.query("SELECT * FROM " + table)).rowCount,
      0,
      table,
    );
  assert.equal(
    (await edit({ action: "archive", version: 2, id })).statusCode,
    403,
  );
  assert.equal(
    (await edit({ action: "archive", version: 2, id }, admin)).statusCode,
    200,
  );
  assert.equal(
    (await edit({ action: "preview", version: 2, id })).statusCode,
    404,
  );
  await toggle(false);
  assert.equal((await apply(next.review, "one")).statusCode, 409);
});
test("only an active team lead can manage presets for the ticket group", async (t) => {
  const s = await staged(t);
  const { admin, agent, toggle, post, edit, path, create } =
    await presetDesk(s);
  await toggle(true);
  const staff = (await s.call("GET", "/v1/me", agent)).json().id;
  const team = { name: "Design", roster: [{ id: staff, lead: true }] };
  const group = (
    await post("/v1/agent/groups", admin, { action: "create", ...team })
  ).json();
  const result = await s.call(
    "PATCH",
    path,
    admin,
    { group_id: group.id },
    { "idempotency-key": "assign", "if-match": '"1"' },
  );
  assert.equal(result.statusCode, 200, result.body);
  const save = () => edit({ ...create, version: 2 }, agent, "lead");
  assert.equal((await save()).statusCode, 200);
  assert.equal(
    (
      await post("/v1/agent/groups", admin, {
        ...team,
        ...group,
        action: "update",
        active: true,
        roster: [{ id: staff, lead: false }],
      })
    ).statusCode,
    200,
  );
  assert.equal((await save()).statusCode, 403);
});
