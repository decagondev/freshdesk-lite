import { test } from "node:test";
import assert from "node:assert/strict";
import { projectCards, journalStatus } from "../planning/project.js";

test("one paginated project request handles partial fields and exposes only journal metadata", () => {
  let calls = 0;
  const item = (n, state, reason, status) => ({
    content_type: "Issue",
    content: {
      number: n,
      body: "omit",
      state,
      state_reason: reason,
      html_url: "https://github.com/decagondev/freshdesk-lite/issues/" + n,
    },
    fields: status ? [{ id: 460163665, value: { name: { raw: status } } }] : [],
  });
  const cards = projectCards((binary, argv) => {
    calls++;
    assert.equal(binary, "gh");
    assert.equal(argv[0], "api");
    assert.ok(argv.includes("--paginate"));
    return JSON.stringify([
      [item(11, "closed", "completed", "Done"), { content_type: "DraftIssue" }],
      [
        item(12, "open", null, "In Progress"),
        item(13, "open"),
        item(14, "closed", "not_planned", "Done"),
      ],
    ]);
  });
  assert.equal(calls, 1);
  assert.deepEqual(cards.map(journalStatus), [
    "Done",
    "In Progress",
    "Open",
    "Deferred",
  ]);
  assert.doesNotMatch(JSON.stringify(cards), /omit/);
});
