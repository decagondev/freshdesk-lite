import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { integration } from "./client.ts";
import { outcomeDesk } from "./outcome-fixture.ts";
import { workload } from "./workload.ts";

test("service reporting agrees with staff and CSV, pages recheck the scope and exclude personal fields", async (t) => {
  const s = await staged(t),
    { issue, request, manage } = integration(s);
  const { admin, filters } = await outcomeDesk(s);
  const client = await issue(admin, ["reports"]);
  const params = filters.replace("to=2026-12-14", "to=2027-01-14");
  const list = "reports?" + params;
  const first = await request(client.credential, list);
  assert.equal(first.statusCode, 200, first.body);
  const data = first.json();
  const staff = (await s.call("GET", "/v1/agent/" + list, admin)).json();
  assert.deepEqual(data.measures, staff.measures);
  assert.deepEqual(data.rows, staff.rows.slice(0, 25));
  assert.equal(data.revision, staff.revision);
  assert.equal(data.pages, 2);
  const rest = list + "&page=2&revision=" + data.revision;
  const page = (await request(client.credential, rest)).json();
  assert.deepEqual([...data.rows, ...page.rows], staff.rows);
  assert.deepEqual((await request(client.credential, rest)).json(), page);
  assert.equal(
    (await request(client.credential, list + "&page=2")).statusCode,
    409,
  );
  assert.equal((await request(client.credential, "tickets")).statusCode, 403);
  assert.equal(
    (await request(client.credential, list, "south")).statusCode,
    401,
  );
  assert.equal(
    (await request((await issue(admin, ["read"])).credential, list)).statusCode,
    403,
  );
  const download = await s.call(
    "GET",
    "/v1/agent/reports/export?" + params,
    admin,
  );
  assert.equal(download.statusCode, 200, download.body);
  assert.equal(download.headers["x-report-revision"], staff.revision);
  assert.doesNotMatch(
    download.body + first.body,
    /Private observation|@|requester_id|ticket_id|Public response/,
  );
  assert.match(download.body, /"All requests","4","2","2","3","80"/);
  assert.match(download.body, /"3","2","2","240"/);
  assert.equal(
    (await manage(admin, { action: "revoke", id: client.id, version: 1 }))
      .statusCode,
    200,
  );
  assert.equal((await request(client.credential, rest)).statusCode, 401);
});
test("group reporting limits rows, neutralises formula labels and stops stale exports after transfers or access loss", async (t) => {
  const s = await staged(t),
    { issue, request } = integration(s);
  const { admin, team, lead, staff, toggle, ids, path } = await workload(s);
  await toggle();
  await lead();
  await s.db.query("UPDATE support_groups SET name=$1 WHERE id=$2", [
    ' =SUM(1,2)"',
    team,
  ]);
  const client = await issue(admin, ["reports"], team);
  const list = path.replace("/v1/agent/", "").replace("03-09", "04-09");
  const api = async () => request(client.credential, list);
  const first = (await api()).json();
  assert.equal(first.rows[0].volume, 5);
  const url = "/v1/agent/" + list.replace("reports?", "reports/export?");
  const second = url + "&page=2&revision=" + first.revision;
  const csv = await s.call("GET", second, staff);
  assert.equal(csv.statusCode, 200, csv.body);
  assert.ok(csv.body.includes(`"' =SUM(1,2)"""`));
  const transfer = await s.call(
    "PATCH",
    "/v1/agent/tickets/" + ids[1],
    admin,
    { group_id: null },
    { "idempotency-key": "transfer", "if-match": '"1"' },
  );
  assert.equal(transfer.statusCode, 200, transfer.body);
  assert.equal((await api()).json().rows[0].volume, 4);
  assert.equal((await s.call("GET", second, staff)).statusCode, 409);
  await s.db.query(
    "UPDATE members SET staff_scope='restricted' WHERE role='agent'",
  );
  assert.equal((await s.call("GET", second, staff)).statusCode, 403);
  await toggle(false);
  assert.equal((await api()).statusCode, 403);
  assert.equal((await s.call("GET", url, admin)).statusCode, 403);
});
