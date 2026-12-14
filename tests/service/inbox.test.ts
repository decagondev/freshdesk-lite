import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";

test("filtered queues page through exact ties and preserve microseconds", async (t) => {
  const { login, call, db } = await staged(t);
  const agent = await login("agent");
  const url = "/v1/agent/tickets";
  await db.query(`INSERT INTO tickets (workspace_id,requester_id,subject,number,updated_at,priority,status)
 SELECT w.id,m.id,'Question',n,'2026-11-05 05:04:03.123456+00',case when n=28 then 'low' else 'high' end,
 case when n=29 then 'resolved' else 'open' end
 FROM workspaces w JOIN members m ON m.workspace_id=w.id CROSS JOIN generate_series(1,29) n
 WHERE w.slug='north' AND m.role='requester'`);
  const page = async (extra = "") => {
    const res = await call(
      "GET",
      url + "?queue=unassigned&priority=high&status=open" + extra,
      agent,
    );
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  };
  const first = await page();
  assert.deepEqual(first.counts, { all: 27, mine: 0, unassigned: 27 });
  assert.equal(first.tickets.length, 25);
  assert.match(first.next, /123456Z_/);
  const second = await page("&before=" + first.next);
  assert.equal(second.next, null);
  const ids = [...first.tickets, ...second.tickets].map((x) => x.id);
  assert.equal(new Set(ids).size, 27);
  assert.deepEqual(ids, [...ids].sort().reverse());
  assert.equal(
    (await call("GET", url, await login("admin", "south"))).json().counts.all,
    0,
  );
  assert.equal((await call("GET", url, await login())).statusCode, 403);
  assert.equal(
    (await call("GET", url + "?before=wrong", agent)).statusCode,
    400,
  );
});
test("Team scope precedes counts and cursor paging, including ties and stale memberships", async (t) => {
  const { call, login, db } = await staged(t);
  const admin = await login("admin"),
    agent = await login("agent"),
    south = await login("admin", "south");
  const who = (await call("GET", "/v1/me", agent)).json().id;
  const path = "/v1/agent/groups";
  const body = {
    name: "Delivery",
    action: "create",
    roster: [{ id: who, lead: true }],
  };
  const created = (
    await call("POST", path, admin, body, { "idempotency-key": "delivery" })
  ).json();
  await db.query(
    `INSERT INTO tickets (workspace_id,requester_id,subject,number,updated_at,group_id,assignee_id)
 SELECT w.id,m.id,'Parcel',n,'2026-10-03 03:04:05.987654+00',CASE WHEN n<=27 THEN $1::uuid END,CASE WHEN n=27 THEN $2::uuid END
 FROM workspaces w JOIN members m ON m.workspace_id=w.id CROSS JOIN generate_series(1,28) n WHERE w.slug='north' AND m.role='requester'`,
    [created.id, who],
  );
  const list = async (
    group: string,
    queue = "unassigned",
    cookie = agent,
    cursor = "",
  ) => {
    const res = await call(
      "GET",
      "/v1/agent/tickets?group=" +
        group +
        "&queue=" +
        queue +
        (cursor ? "&before=" + cursor : ""),
      cookie,
    );
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  };
  const first = await list(created.id);
  assert.deepEqual(first.counts, { all: 27, mine: 1, unassigned: 26 });
  assert.deepEqual(await list("mine"), first);
  assert.equal((await list("mine", "mine")).tickets[0].number, 27);
  assert.equal((await list("none")).tickets[0].number, 28);
  const second = await list(created.id, "unassigned", agent, first.next);
  assert.deepEqual(
    await list(created.id, "unassigned", agent, first.next),
    second,
  );
  assert.equal(
    new Set([...first.tickets, ...second.tickets].map((t) => t.id)).size,
    26,
  );
  assert.equal((await list(created.id, "all", south)).counts.all, 0);
  assert.deepEqual((await list(created.id, "all", south)).groups, []);
  assert.equal(
    (await list(created.id, "all", admin)).tickets[0].eligible,
    false,
  );
  assert.equal(
    (
      await call(
        "POST",
        path,
        admin,
        { ...body, ...created, action: "update", active: true, roster: [] },
        { "idempotency-key": "remove" },
      )
    ).statusCode,
    200,
  );
  assert.equal((await list("mine")).counts.all, 0);
  assert.equal((await list(created.id)).counts.unassigned, 27);
  assert.equal((await list(created.id)).tickets[0].eligible, false);
});
