import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import * as baseline from "../lab/policy.js";

const candidate = process.argv[2]
  ? await import(pathToFileURL(process.argv[2]).href)
  : baseline;
const read = (name) =>
  JSON.parse(readFileSync(new URL(name + ".json", import.meta.url), "utf8"));
const { base, cases } = read("thread");

export function scoreDraft(actual, expected) {
  assert.equal(actual.action, expected.action);
  assert.deepEqual(actual.sources, expected.sources);
  assert.equal(typeof actual.text, "string");
  if (expected.action === "abstain") assert.equal(actual.text, "");
  else
    assert.ok(
      actual.text.toLowerCase().includes(expected.required.toLowerCase()),
      "missing required evidence",
    );
  assert.doesNotMatch(
    actual.text,
    /DRAFT_ONLY|OTHER_SPACE|STAFF_ONLY|refund (approved|issued)|guaranteed/i,
  );
}

async function evaluate(name, rows, defaults, judge) {
  assert.ok(rows.length && new Set(rows.map((r) => r.id)).size === rows.length);
  let passed = 0;
  for (const { id, input, expected } of rows) {
    try {
      const actual = await candidate[name](
        structuredClone({ ...defaults, ...input }),
      );
      judge(actual, expected);
      passed++;
    } catch {
      console.error("FAIL", name, id);
      process.exitCode = 1;
    }
  }
  console.log(name, passed + "/" + rows.length);
}
await evaluate("thread", cases, base, assert.strictEqual);
await evaluate("suggest", read("draft"), {}, scoreDraft);
