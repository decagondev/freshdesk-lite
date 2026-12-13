import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { checkStory, repository, storyNumber } from "./ticket.js";
import { stories } from "./load.js";
import ids from "./issues.json" with { type: "json" };

const gh = (...args) =>
  JSON.parse(
    execFileSync("gh", args, {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    }),
  );
const pr =
  process.env.GITHUB_EVENT_NAME === "pull_request"
    ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"))
        .pull_request
    : null;
const done = process.argv[2] === "--done";
const number = done
  ? Number(process.argv[3])
  : storyNumber(
      pr?.head.ref ??
        execFileSync("git", ["branch", "--show-current"], {
          encoding: "utf8",
        }).trim(),
      pr ? (pr.body ?? "") : undefined,
    );
assert.ok(Number.isSafeInteger(number) && number > 0);
const api = (path) => gh("api", "repos/" + repository + "/" + path);
const issue = api("issues/" + number);
const parentNumber = Number(issue.parent_issue_url?.split("/").at(-1));
assert.ok(parentNumber, "Set the native parent epic first");
const parent = api("issues/" + parentNumber);
let status;
if (pr) {
  // Project 15 belongs to the user. The repository CI token has no project grant.
  assert.equal(pr.base.repo.full_name, repository);
  const story = stories.find((s) => ids[s.id] === number);
  assert.ok(story, "Register the issue in planning before opening the PR");
  assert.equal(ids[story.id[0]], parentNumber);
  assert.equal(issue.title, "[" + story.id + "] " + story.feature);
  assert.ok(issue.milestone?.title.startsWith(story.wave + " "));
} else {
  assert.equal(gh("api", "user").login, "decagondev");
  const board = gh(
    "project",
    "item-list",
    "15",
    "--owner",
    "decagondev",
    "--limit",
    "1000",
    "--format",
    "json",
  );
  const card = board.items.find((i) => i.content.url === issue.html_url);
  assert.ok(
    card?.status,
    "Add the issue to the delivery board and set its status",
  );
  status = card.status;
}
checkStory(issue, parent, status, done);
console.log(
  "#" + number,
  issue.title,
  "under #" + parentNumber,
  status ?? "PR link verified",
);
// Keep the portable copy aligned with verified delivery. Never query project 15 in CI.
if (done && !pr) {
  execFileSync(process.execPath, ["ops/site.js", "--github"], {
    stdio: "inherit",
  });
}
