import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { configure } from "./form-fixture.ts";
import { service } from "../../app/server.ts";
const path = "/v1/agent/batch/";
test("Resume a reviewed assignment after interruption, membership removal and worker replacement", async (t) => {
  const s = await staged(t);
  const { call, login, db } = s;
  const admin = await login("admin"),
    lead = await login("agent"),
    other = await login("admin", "south");
  const { id: staff, workspace_id: w } = (
    await call("GET", "/v1/me", lead)
  ).json();
  const peer = (await call("GET", "/v1/me", admin)).json().id;
  const post = (
    url: string,
    data: Record<string, unknown>,
    cookie = admin,
    key: string = randomUUID(),
  ) => call("POST", "/v1/" + url, cookie, data, { "idempotency-key": key });
  const roster = [
    { id: staff, lead: true },
    { id: peer, lead: false },
  ];
  const team = async (name: string) =>
    (await post("agent/groups", { action: "create", name, roster })).json();
  const a = await team("A"),
    b = await team("B");
  await post("admin/staff-access", {
    id: staff,
    version: 1,
    scope: "lead",
    outside: false,
    unassigned: true,
  });
  await post("agent/alerts", { assignments: true, replies: false });
  const { rows: items } = await db.query(
    `INSERT INTO tickets(workspace_id,requester_id,number,subject,group_id)
 SELECT workspace_id,id,n,'Test '||n,CASE WHEN n=2 THEN $3::uuid ELSE $2::uuid END
 FROM members CROSS JOIN generate_series(1,4)n WHERE workspace_id=$1 AND role='requester' ORDER BY n RETURNING id,version`,
    [w, a.id, b.id],
  );
  const plan = (
    await call("POST", path + "preview", lead, {
      items,
      change: { assignee_id: peer },
    })
  ).json().review;
  assert.equal(plan.items.length, 4);
  const apply = (body = plan, user = lead, key = "one") =>
    post("agent/batch/commit", body, user, key);
  assert.equal(
    (await apply({ ...plan, change: { assignee_id: null } })).statusCode,
    409,
  );
  assert.equal((await apply(plan, other)).statusCode, 409);
  assert.equal((await apply(plan, admin)).statusCode, 409);
  // This disposable schema prevents the second update from committing.
  await db.query(
    "ALTER TABLE tickets ADD CONSTRAINT simulated_interruption CHECK(number<>2 OR version=1)",
  );
  assert.equal((await apply()).statusCode, 500);
  const count = async () =>
    (
      await db.query(
        "SELECT count(*)::int AS n FROM notification_outbox WHERE audience='staff'",
      )
    ).rows[0].n;
  assert.equal(await count(), 1);
  await db.query("ALTER TABLE tickets DROP CONSTRAINT simulated_interruption");
  const revoke = await post("agent/groups", {
    action: "update",
    ...b,
    name: "B",
    active: true,
    roster: [{ id: peer, lead: true }],
  });
  assert.equal(revoke.statusCode, 200, revoke.body);
  await call(
    "PATCH",
    "/v1/agent/tickets/" + items[2].id,
    admin,
    { priority: "high" },
    { "idempotency-key": "edit", "if-match": '"1"' },
  );
  const replacement = service(db, "restarted");
  t.after(() => replacement.close());
  const resume = () =>
    replacement.inject({
      method: "POST",
      url: path + "commit",
      payload: plan,
      headers: { cookie: lead, "idempotency-key": "one" },
    });
  const first = await resume();
  assert.equal(first.statusCode, 200, first.body);
  assert.deepEqual(
    first.json().rows.map((x: { state: string }) => x.state),
    ["applied", "unavailable", "stale", "applied"],
  );
  assert.equal(first.json().applied, 2);
  assert.ok(!first.json().rows[1].number);
  for (const retry of await Promise.all([resume(), resume()]))
    assert.deepEqual(retry.json(), first.json());
  assert.equal(await count(), 2);
  assert.equal(
    (await db.query("SELECT * FROM ticket_changes WHERE actor_id=$1", [staff]))
      .rowCount,
    2,
  );
  assert.equal((await apply({ ...plan, items: [items[0]] })).statusCode, 409);
  await post("agent/groups", {
    action: "update",
    ...a,
    name: "A",
    active: true,
    roster: [{ id: peer, lead: true }],
  });
  const hidden = (await resume()).json();
  assert.equal(hidden.applied, 0);
  assert.ok(
    hidden.rows.every((x: { state: string }) => x.state === "unavailable"),
  );
});
test("A new closure requirement blocks an earlier review and a tag retry makes one change", async (t) => {
  const s = await staged(t);
  const { admin, amount, config, type_id, publish } = await configure(s);
  const ticket = (
    await s.call(
      "POST",
      "/v1/me/tickets",
      await s.login(),
      { subject: "Test", body: "Help" },
      { "idempotency-key": "new" },
    )
  ).json();
  const { rows: items } = await s.db.query(
    "UPDATE tickets SET status='resolved',type_id=$2 WHERE id=$1 RETURNING id,version",
    [ticket.id, type_id],
  );
  const preview = async (change: object) =>
    (await s.call("POST", path + "preview", admin, { items, change })).json()
      .review;
  const apply = async (body: Record<string, unknown>, key: string) =>
    (
      await s.call("POST", path + "commit", admin, body, {
        "idempotency-key": key,
      })
    ).json();
  const closure = await preview({ status: "closed" });
  const { id, type_id: _, ...definition } = amount;
  await publish("fields", {
    version: config.version,
    type_id,
    id,
    field: { ...definition, requiredFor: ["closed"] },
  });
  const result = await apply(closure, "close");
  assert.equal(result.rows[0].state, "blocked");
  assert.match(result.rows[0].reason, /required/);
  const tag = await preview({ tags: { add: ["Review"] } });
  for (let i = 0; i < 2; i++)
    assert.equal((await apply(tag, "add")).applied, 1);
  assert.equal((await s.db.query("SELECT * FROM ticket_tags")).rowCount, 1);
  assert.equal((await s.db.query("SELECT * FROM ticket_changes")).rowCount, 1);
  const set = await s.call(
    "PATCH",
    "/v1/agent/tickets/" + ticket.id,
    admin,
    { answers: { [id]: 0 }, form_version: config.version + 1 },
    { "if-match": '"2"', "idempotency-key": "fill" },
  );
  assert.equal(set.statusCode, 200, set.body);
  items[0].version = 3;
  const ready = await preview({ status: "closed" });
  for (let i = 0; i < 2; i++)
    assert.equal((await apply(ready, "finish")).applied, 1);
  assert.deepEqual(
    (
      await s.db.query("SELECT status,version FROM tickets WHERE id=$1", [
        ticket.id,
      ])
    ).rows[0],
    { status: "closed", version: 4 },
  );
});
