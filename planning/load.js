import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

function load(file) {
  const [header, ...rows] = readFileSync(
    new URL(file + ".psv", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\r?\n/);
  const fields = header.split("|");
  return rows.map((row) => {
    const values = row.split("|");
    assert.equal(fields.length, values.length, row);
    assert.ok(
      values.every((v) => v.trim().length),
      row,
    );
    return Object.fromEntries(fields.map((key, i) => [key, values[i]]));
  });
}

export const waves = load("waves");
export const stories = load("stories");
export const epics = load("epics");

const seen = new Map();
for (const s of stories) {
  assert.ok(!seen.has(s.id) && epics.some((e) => e.epic === s.id[0]));
  assert.ok(waves.some((w) => w.wave === s.wave));
  s.deps = s.depends === "-" ? [] : s.depends.split(" ");
  for (const d of s.deps)
    assert.ok(seen.get(d) <= s.wave, s.id + " depends on " + d);
  seen.set(s.id, s.wave);
}
for (const e of epics) assert.ok(stories.some((s) => s.id[0] === e.epic));
