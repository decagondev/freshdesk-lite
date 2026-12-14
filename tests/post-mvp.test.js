import test from "node:test";
import assert from "node:assert/strict";
import { stories, epics } from "../planning/load.js";
import ids from "../planning/issues.json" with { type: "json" };

const byId = new Map(stories.map((s) => [s.id, s]));
const mvp = stories.filter((s) => /^W[0-5]$/.test(s.wave) && s.id !== "F06");
const future = stories.filter((s) => /^W[6-8]$/.test(s.wave));
function ancestors(id, seen = new Set()) {
  for (const d of byId.get(id).deps) {
    if (seen.has(d)) continue;
    seen.add(d);
    ancestors(d, seen);
  }
  return seen;
}
test("the original release keeps its 38 issues and no reverse dependencies", () => {
  assert.deepEqual(
    mvp.map((s) => ids[s.id]).sort((a, b) => a - b),
    Array.from({ length: 38 }, (_, i) => 11 + i),
  );
  for (const s of mvp) {
    for (const d of ancestors(s.id))
      assert.ok(!future.some((item) => item.id === d));
  }
  const parents = new Set(future.map((s) => s.id[0]));
  assert.equal(parents.size, 11);
  assert.ok(
    epics
      .filter((e) => parents.has(e.epic))
      .every((e) => Number.isInteger(ids[e.epic])),
  );
  assert.equal(new Set(Object.values(ids)).size, Object.keys(ids).length);
});
test("post-MVP waves depend on the preceding release and end in a complete rehearsal", () => {
  for (const [wave, exit, prior, count] of [
    ["W6", "V05", "U01", 18],
    ["W7", "N07", "V05", 23],
    ["W8", "L08", "N07", 25],
  ]) {
    const rows = future.filter((s) => s.wave === wave);
    assert.equal(rows.length, count);
    const closing = ancestors(exit);
    for (const s of rows) {
      assert.ok(
        s.id === exit || closing.has(s.id),
        "Missing from exit " + s.id,
      );
      assert.ok(
        s.id === prior || ancestors(s.id).has(prior),
        "Missing prerequisite " + s.id,
      );
      assert.ok(
        !Array.from(ancestors(s.id)).some((d) => byId.get(d).wave === "Z0"),
      );
    }
  }
  for (const terminal of ["C02", "C03", "C05", "R02", "X02", "X03", "A04"])
    assert.ok(ancestors("U01").has(terminal));
});
