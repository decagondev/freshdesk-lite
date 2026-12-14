import assert from "node:assert/strict";

export const repository = "decagondev/freshdesk-lite";

export function storyNumber(branch, body) {
  const match = /^(\d+)-[a-z0-9][a-z0-9-]*$/.exec(branch);
  assert.ok(match, "Name the branch <issue number>-<description>");
  const number = Number(match[1]);
  if (body !== undefined) {
    const links = [...body.matchAll(/^Closes #(\d+)[ \t]*\r?$/gim)];
    assert.deepEqual(
      links.map((m) => Number(m[1])),
      [number],
      "Include one standalone Closes #number line matching the branch",
    );
  }
  return number;
}

export const owner = "decagondev";
export const isClaimed = (issue) =>
  issue.assignees?.some((user) => user.login === owner) === true;

export function checkStory(issue, parent, projectStatus, done = false) {
  checkMetadata(issue, parent, done);
  for (const item of [issue, parent])
    assert.ok(isClaimed(item), "Assign " + owner + " to story and epic");
  if (projectStatus !== undefined)
    assert.equal(
      projectStatus,
      done ? "Done" : "In Progress",
      "Check project 15 status",
    );
}

export function checkMetadata(issue, parent, done = false) {
  const has = (item, label) => item.labels.some((l) => l.name === label);
  assert.ok(has(issue, "story") && !issue.pull_request, "Use a story issue");
  assert.equal(
    issue.parent_issue_url,
    "https://api.github.com/repos/" + repository + "/issues/" + parent.number,
    "Set the native parent issue",
  );
  assert.ok(has(parent, "epic"), "Parent must be an epic");
  assert.ok(issue.milestone, "Set milestone");
  assert.ok(
    issue.labels.some((l) => /^P[012]$/.test(l.name)),
    "Set a priority",
  );
  assert.ok(
    issue.labels.some((l) => l.name.startsWith("size-")),
    "Set a size",
  );
  assert.equal(issue.state, done ? "closed" : "open");
  if (done) assert.equal(issue.state_reason, "completed");
  else {
    assert.equal(parent.state, "open", "Choose an open epic");
    assert.equal(
      issue.issue_dependencies_summary.blocked_by,
      0,
      "Resolve blockers first",
    );
  }
}
