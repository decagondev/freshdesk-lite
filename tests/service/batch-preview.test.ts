import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { configure } from "./form-fixture.ts";

test("Preview combines eligible, stale, closed, unavailable and blocked rows without writes", async (t) => {
  const s = await staged(t);
  const { login, call, db } = s;
  const { admin, type_id } = await configure(s, "north", "Support", {
    active: true,
    position: 1,
    visibility: "staff",
    kind: "checkbox",
    label: "Review",
    requiredFor: ["closed"],
  });
  const agent = await login("agent"),
    south = await login("admin", "south"),
    customer = await login();
  const { workspace_id: w, id: staff } = (
    await call("GET", "/v1/me", agent)
  ).json();
  const { id: peer } = (await call("GET", "/v1/me", admin)).json();
  const team = (
    await call(
      "POST",
      "/v1/agent/groups",
      admin,
      {
        action: "create",
        name: "Products",
        roster: [
          { id: staff, lead: true },
          { id: peer, lead: false },
        ],
      },
      { "idempotency-key": "team" },
    )
  ).json();
  const { rows: items } = await db.query(
    `INSERT INTO tickets(workspace_id,requester_id,number,subject,status,type_id,group_id)
 SELECT workspace_id,id,n,'Hidden subject '||n,CASE n WHEN 2 THEN 'closed' WHEN 3 THEN 'open' ELSE 'resolved' END,
 CASE WHEN n=4 THEN $2::uuid END,CASE WHEN n<>6 THEN $3::uuid END
 FROM members CROSS JOIN generate_series(1,6)n WHERE workspace_id=$1 AND role='requester' ORDER BY n RETURNING id,version`,
    [w, type_id, team.id],
  );
  items[4].version = 9;
  items.push({ id: randomUUID(), version: 1 });
  const snapshot = async () =>
    (
      await db.query(`SELECT (SELECT json_agg(t ORDER BY number) FROM tickets t) tickets,
 (SELECT count(*) FROM ticket_changes) changes,(SELECT count(*) FROM notification_outbox) alerts,(SELECT count(*) FROM audit_events) audits,
 (SELECT count(*) FROM receipts) receipts,(SELECT count(*) FROM workspace_tags) tags`)
    ).rows;
  const preview = (
    change: Record<string, unknown>,
    user = admin,
    selection = items,
  ) =>
    call("POST", "/v1/agent/batch/preview", user, { items: selection, change });
  const close = { status: "closed" };
  const before = await snapshot();
  const result = await preview(close);
  assert.equal(result.statusCode, 200, result.body);
  assert.deepEqual(result.json().counts, {
    eligible: 2,
    closed: 1,
    stale: 1,
    blocked: 2,
    unavailable: 1,
    unchanged: 0,
  });
  assert.deepEqual(result.json().rows, (await preview(close)).json().rows);
  assert.deepEqual(result.json().review.items, [items[0], items[5]]);
  assert.match(result.json().rows[3].reason, /required/);
  assert.equal(
    (await preview({ tags: { add: ["New"] } })).json().counts.eligible,
    4,
  );
  assert.equal(
    (await preview({ tags: { remove: ["Unused"] } })).json().counts.unchanged,
    4,
  );
  assert.equal(
    (await preview({ assignee_id: staff })).json().counts.eligible,
    4,
  );
  assert.equal(
    (await preview({ assignee_id: randomUUID() })).json().counts.blocked,
    4,
  );
  assert.equal(
    (await preview(close, admin, [items[0], items[0]])).statusCode,
    400,
  );
  assert.equal(
    (
      await preview(
        close,
        admin,
        Array.from({ length: 26 }, () => ({ id: randomUUID(), version: 1 })),
      )
    ).statusCode,
    400,
  );
  for (const actor of [customer, agent])
    assert.equal((await preview(close, actor)).statusCode, 403);
  const outside = (await preview(close, south)).json();
  assert.equal(outside.counts.unavailable, 7);
  assert.ok(outside.rows.every((r: object) => !Object.hasOwn(r, "number")));
  assert.deepEqual(await snapshot(), before);
  await db.query(
    "UPDATE members SET staff_scope='lead',allow_outside=true,allow_unassigned=true WHERE id=$1",
    [staff],
  );
  const scoped = await preview(close, agent);
  assert.equal(scoped.json().counts.unavailable, 2);
  assert.equal(scoped.json().counts.eligible, 1);
  assert.doesNotMatch(scoped.body, /Hidden subject/);
});
