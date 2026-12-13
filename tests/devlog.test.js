import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("published handovers retain the next step as of the original change", () => {
  const entries = readFileSync("DEVLOG.md", "utf8").split(/^## /m);
  for (const id of [11, 12, 13]) {
    const entry = entries.find(part => part.startsWith("2026-12-13 · [#" + id + "]"));
    assert.ok(entry?.includes("**Next** · #" + (id + 1) + " ·"));
  }
});
