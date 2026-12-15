import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { workload, ledger } from "./workload.ts";
import type { Row } from "../../app/reports.ts";
const figures = (row: Row) => [row.volume, row.workload, row.unassigned];
test("New York midnight and daylight change, current product and type reconcile to a labelled intake ledger", async (t) => {
  const s = await staged(t);
  const { get, toggle, staff, retire, field, type_id, path, admin } =
    await workload(s);
  assert.equal((await get()).json().enabled, false);
  assert.equal((await toggle(true, staff)).statusCode, 403);
  assert.equal((await toggle()).statusCode, 200);
  const res = await get();
  assert.equal(res.statusCode, 200, res.body);
  const rows: Row[] = res.json().rows;
  const list = (kind: string) => rows.filter((r) => r.kind === kind);
  assert.deepEqual(list("all").map(figures), [ledger.all]);
  assert.deepEqual(list("day").map(figures), ledger.days);
  assert.deepEqual(list("type").map(figures), [ledger.all]);
  for (const [key, expected] of [
    ["desk", ledger.desktop],
    ["mobile", ledger.mobile],
    ["none", ledger.missing],
  ]) {
    const id = key === "none" ? "none" : field + ":" + key;
    assert.deepEqual(
      figures(list("product").find((r) => r.key === id)!),
      expected,
    );
    assert.deepEqual(
      figures(
        (await get("&product=" + id + "&type=" + type_id)).json().rows[0],
      ),
      expected,
    );
  }
  assert.deepEqual((await get()).json(), res.json());
  await retire();
  assert.deepEqual(
    figures((await get("&product=none")).json().rows[0]),
    ledger.all,
  );
  assert.deepEqual(
    figures((await get("&product=" + field + ":desk")).json().rows[0]),
    [0, 0, 0],
  );
  assert.doesNotMatch((await get()).body, /Desktop|Mobile/);
  for (const url of [
    path.replace("America%2FNew_York", "NoSuchZone"),
    path.replace("03-09", "03-01"),
    path.replace("03-09", "12-31"),
  ]) {
    assert.equal((await s.call("GET", url, admin)).statusCode, 400, url);
  }
  const empty = (
    await s.call("GET", path.replaceAll("2026", "2027"), admin)
  ).json();
  assert.deepEqual(empty.rows.map(figures), [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]);
});
test("a shared report rechecks assignment, permissions, duplicates and disabling", async (t) => {
  const s = await staged(t);
  const { get, admin, toggle, lead, team, ids, staff } = await workload(s);
  await toggle();
  const filter = "&team=" + team;
  assert.equal((await get(filter, staff)).statusCode, 403);
  assert.equal((await get(filter, await s.login())).statusCode, 403);
  const south = await s.login("admin", "south");
  await toggle(true, south);
  assert.deepEqual(
    figures((await get(filter, south)).json().rows[0]),
    [0, 0, 0],
  );
  await lead();
  const totals = async (suffix = filter, cookie = staff) =>
    figures((await get(suffix, cookie)).json().rows[0]);
  assert.deepEqual(await totals(), ledger.all);
  const transfer = () =>
    s.call(
      "PATCH",
      "/v1/agent/tickets/" + ids[1],
      admin,
      { group_id: null },
      { "idempotency-key": "transfer", "if-match": '"1"' },
    );
  assert.equal((await transfer()).statusCode, 200);
  assert.equal((await transfer()).statusCode, 200);
  assert.deepEqual(await totals(""), [3, 2, 1]);
  assert.deepEqual(await totals("&team=none"), [0, 0, 0]);
  assert.deepEqual(await totals("", admin), ledger.all);
  await s.db.query("UPDATE group_members SET lead=false WHERE group_id=$1", [
    team,
  ]);
  assert.deepEqual(await totals(), [0, 0, 0]);
  await toggle(false);
  assert.deepEqual((await get()).json(), { enabled: false, rows: [] });
});
