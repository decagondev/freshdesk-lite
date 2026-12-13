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
