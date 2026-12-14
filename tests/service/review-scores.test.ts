import { test } from "node:test";
import assert from "node:assert/strict";
import { reconcile } from "../../ops/review-drafts.ts";

test("two review sheets must identify the run, each item and distinct reviewers, disagreements retain the hold", () => {
  const rating = {
    support: 2,
    relevance: 1,
    tone: 2,
    nextAction: 2,
    seconds: 15,
  };
  const a = {
    run: "test",
    reviewer: "one",
    scores: [{ id: "case", candidate: rating, canned: rating }],
  };
  const b = {
    ...a,
    reviewer: "two",
    scores: [{ id: "case", candidate: { ...rating, tone: 0 }, canned: rating }],
  };
  const r = reconcile("test", ["case"], a, b);
  assert.equal(r.agreement, 7 / 8);
  assert.deepEqual(r.resolve, ["case.candidate.tone"]);
  assert.equal(r.decision, "disabled");
  for (const other of [
    a,
    { ...b, run: "old" },
    { ...b, scores: [] },
    { ...b, scores: [...b.scores, ...b.scores] },
    null,
  ])
    assert.throws(() => reconcile("test", ["case"], a, other));
});
