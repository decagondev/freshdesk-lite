import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { enable, basePolicy, weekdays } from "./targets.ts";
test("deadline filters share one scoped snapshot for counts, exports and personal views", async (t) => {
  const s = await staged(t);
  const { login, call, db } = s;
  const { post } = files(s);
  const admin = await login("admin"),
    agent = await login("agent"),
    owner = await login(),
    south = await login("agent", "south");
  await enable(s, admin, weekdays, { ...basePolicy, pauses: ["pending"] });
  const staff = (await call("GET", "/v1/me", agent)).json();
  const group = (
    await post("/v1/agent/groups", admin, {
      action: "create",
      name: "Selected",
      roster: [{ id: staff.id, lead: true }],
    })
  ).json();
  const restrict = await post("/v1/admin/staff-access", admin, {
    id: staff.id,
    version: 1,
    scope: "restricted",
    outside: false,
    unassigned: true,
  });
  assert.equal(restrict.statusCode, 200);
  const queue = "/v1/agent/tickets";
  const create = async (subject: string, team = true) => {
    const { id } = (
      await post("/v1/me/tickets", owner, { subject, body: "Synthetic" })
    ).json();
    if (team)
      await db.query("UPDATE tickets SET group_id=$1 WHERE id=$2", [
        group.id,
        id,
      ]);
    return id;
  };
  const near = await create("Urgent"),
    hidden = await create("Hidden", false);
  assert.equal(
    (
      await post("/v1/admin/calendar", admin, {
        revision: 1,
        enabled: true,
        definition: { ...weekdays, zone: "Asia/Tokyo" },
      })
    ).statusCode,
    200,
  );
  const late = await create("Late"),
    paused = await create("Paused"),
    later = await create("Later");
  await db.query(
    "UPDATE service_intervals SET due_at=now()+interval '2 hours'",
  );
  await db.query(
    "UPDATE service_intervals SET due_at=now()-interval '20 minutes' WHERE ticket_id=$1 AND kind='first'",
    [late],
  );
  await db.query(
    "UPDATE service_intervals SET due_at=now()+interval '30 minutes' WHERE ticket_id=ANY($1::uuid[])",
    [[near, hidden]],
  );
  assert.equal(
    (
      await call(
        "PATCH",
        queue + "/" + paused,
        agent,
        { status: "pending" },
        { "if-match": '"1"', "idempotency-key": "hold" },
      )
    ).statusCode,
    200,
  );
  const get = async (q: string, cookie = agent) => {
    const r = await call("GET", queue + "?" + q, cookie);
    assert.equal(r.statusCode, 200, r.body);
    return r.json();
  };
  for (const [key, id] of [
    ["due", near],
    ["overdue", late],
    ["paused", paused],
  ]) {
    const query = "deadline=" + key;
    const result = await get(query);
    assert.deepEqual(result.counts, { all: 1, mine: 0, unassigned: 1 });
    assert.equal(result.tickets[0].id, id);
    assert.ok(
      result.tickets[0].deadlines.some(
        (d: { state: string }) => d.state === key,
      ),
    );
    assert.equal(
      result.tickets[0].deadlines[0].calendar_revision,
      id === near ? 1 : 2,
    );
    const rows = (await call("GET", "/v1/agent/export?" + query, agent)).json();
    assert.equal(rows.length, 1);
    assert.doesNotMatch(JSON.stringify(result), /Hidden/);
  }
  assert.equal((await get("deadline=due", admin)).counts.all, 2);
  assert.equal((await get("deadline=due", south)).counts.all, 0);
  assert.ok(
    (await get("deadline=later")).tickets.some(
      (t: { id: string }) => t.id === later,
    ),
  );
  const saved = await post("/v1/agent/views", agent, {
    action: "save",
    name: "At risk",
    filters: { deadline: "due" },
  });
  assert.equal(saved.statusCode, 200, saved.body);
  const view = "view=" + saved.json().id;
  assert.equal((await get(view)).counts.all, 1);
  await db.query("DELETE FROM group_members WHERE member_id=$1", [staff.id]);
  assert.equal((await get(view)).counts.all, 0);
  assert.equal((await get("deadline=overdue")).tickets.length, 0);
  assert.equal((await call("GET", queue + "/" + late, agent)).statusCode, 404);
  assert.equal(
    (await call("GET", "/v1/agent/export?" + view, agent)).json().length,
    0,
  );
  assert.equal(
    (
      await post("/v1/admin/targets", admin, {
        calendar_revision: 2,
        policy: { ...basePolicy, enabled: false, revision: 1 },
      })
    ).statusCode,
    200,
  );
  assert.equal((await get("deadline=due", admin)).counts.all, 0);
  assert.match((await get(view)).warning, /off/);
  const off = await get("", admin);
  assert.equal(off.clocks, false);
  assert.ok(off.tickets.every((t: { deadlines: unknown }) => !t.deadlines));
  const detail = (await call("GET", queue + "/" + near, admin)).json();
  assert.equal(detail.replies_due, null);
  assert.deepEqual(detail.cycles, []);
  assert.equal(
    (await call("GET", queue + "?deadline=unexpected", admin)).statusCode,
    400,
  );
});
