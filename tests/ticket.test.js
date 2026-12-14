import test from "node:test";
import assert from "node:assert/strict";
import { checkStory, storyNumber, repository } from "../planning/ticket.js";

const parent = {
  number: 1,
  assignees: [{ login: "decagondev" }],
  labels: [{ name: "epic" }],
  state: "open",
};
const issue = {
  state: "open",
  labels: ["story", "P0", "size-S"].map((name) => ({ name })),
  parent_issue_url: "https://api.github.com/repos/" + repository + "/issues/1",
  milestone: { title: "W0" },
  assignees: [{ login: "decagondev" }],
  issue_dependencies_summary: { blocked_by: 0 },
};

test("branch and pull request must identify the same story", () => {
  assert.equal(
    storyNumber("49-reconcile-delivery", "Work\r\nCloses #49\r\n"),
    49,
  );
  assert.throws(() => storyNumber("main"));
  for (const body of ["", "Closes #4", "Closes #49\nCloses #50"])
    assert.throws(() => storyNumber("49-tracking", body));
});

test("work needs an epic, an owner, no open blockers and the right board status", () => {
  checkStory(issue, parent, "In Progress");
  for (const patch of [
    { assignees: [] },
    { assignees: [{ login: "another" }] },
    { parent_issue_url: null },
    { milestone: null },
    { issue_dependencies_summary: { blocked_by: 1 } },
    { labels: [] },
  ])
    assert.throws(() =>
      checkStory({ ...issue, ...patch }, parent, "In Progress"),
    );
  assert.throws(() =>
    checkStory(issue, { ...parent, labels: [] }, "In Progress"),
  );
  assert.throws(() => checkStory(issue, parent, "Todo"));
  assert.throws(() => checkStory(issue, parent, "Done", true));
  checkStory(
    { ...issue, state: "closed", state_reason: "completed" },
    parent,
    "Done",
    true,
  );
});
test("the exact owner must remain on both issues through closure, alongside collaborators", () => {
  const another = { login: "collaborator" };
  for (const done of [false, true]) {
    const item = done
      ? { ...issue, state: "closed", state_reason: "completed" }
      : issue;
    const status = done ? "Done" : "In Progress";
    assert.throws(() =>
      checkStory({ ...item, assignees: [another] }, parent, status, done),
    );
    assert.throws(() =>
      checkStory(item, { ...parent, assignees: [] }, status, done),
    );
    checkStory(
      { ...item, assignees: [another, ...issue.assignees] },
      parent,
      status,
      done,
    );
  }
});
