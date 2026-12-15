import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { examples, outcomeDesk } from "./outcome-fixture.ts";
test("outcomes reconcile elapsed and working minutes, missed deadlines, holds, reopening and missing ratings", async (t) => {
  const s = await staged(t);
  const { get, stop, admin } = await outcomeDesk(s);
  const report = await get();
  assert.equal(report.statusCode, 200, report.body);
  const data = report.json().measures;
  assert.deepEqual(data.elapsed, examples.elapsed);
  const openCycles = await s.db
    .query(`SELECT t.number,i.version FROM current_intervals i JOIN tickets t ON (t.workspace_id,t.id)=(i.workspace_id,i.ticket_id)
 WHERE i.kind='resolution' AND i.finished_at IS NULL ORDER BY t.number`);
  assert.deepEqual(openCycles.rows, [
    { number: 3, version: 1 },
    { number: 4, version: 4 },
  ]);
  assert.deepEqual(data.targets, examples.targets);
  assert.deepEqual((await get()).json().measures, data);
  assert.doesNotMatch(report.body, /Private observation/);
  const south = await s.login("admin", "south");
  await files(s).post("/v1/admin/reporting", south, { enabled: true });
  const empty = (await get(south)).json().measures;
  assert.equal(empty.elapsed.rated, 0);
  assert.equal(empty.elapsed.first_minutes, null);
  assert.equal(empty.targets, null);
  const filtered = (
    await get(admin, "&team=00000000-0000-4000-8000-000000000001")
  ).json().measures;
  assert.equal(filtered.elapsed.answered, 0);
  assert.equal(filtered.targets[0].working_minutes, null);
  assert.equal((await stop()).statusCode, 200);
  assert.deepEqual((await get()).json().measures, { ...data, targets: null });
});
