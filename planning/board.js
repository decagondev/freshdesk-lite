import { projectCards } from "./project.js";
// Read-only audit using the Windows GH session with access to the user project.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { stories, epics } from "./load.js";
import ids from "./issues.json" with { type: "json" };
import { isClaimed, owner, repository } from "./ticket.js";

const gh = (...args) =>
  JSON.parse(
    execFileSync("gh", args, {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    }),
  );
assert.equal(gh("api", "user").login, "decagondev");
const issues = gh(
  "api",
  "--paginate",
  "--slurp",
  "repos/" + repository + "/issues?state=all&per_page=100",
)
  .flat()
  .filter((i) => !i.pull_request);
const byNumber = new Map(issues.map((i) => [i.number, i]));
const cards = new Map(projectCards().map((i) => [i.url, i]));
const failures = [];
const counts = {};
const expected = new Set();
for (const entry of [...epics, ...stories]) {
  const id = entry.id ?? entry.epic;
  const number = ids[id];
  const issue = byNumber.get(number);
  const card = cards.get(issue?.html_url);
  const check = (pass, detail) => {
    if (!pass) failures.push(id + " #" + number + " " + detail);
  };
  check(!expected.has(number), "duplicate mapping");
  expected.add(number);
  check(issue && card, "missing issue or project card");
  if (!issue || !card) continue;
  check(
    issue.title === "[" + id + "] " + (entry.feature ?? entry.name),
    "title mismatch",
  );
  check(
    issue.labels.some((l) => l.name === (entry.id ? "story" : "epic")),
    "incorrect type label",
  );
  check(
    ["Todo", "In Progress", "Done"].includes(card.status),
    "missing status",
  );
  check(
    (issue.state === "closed") === (card.status === "Done"),
    "state/status mismatch",
  );
  const wave = entry.wave ?? stories.find((s) => s.id[0] === entry.epic)?.wave;
  if (/^W[6-8]$/.test(wave)) {
    check(
      issue.labels.some((l) => l.name === "post-mvp"),
      "missing post-MVP label",
    );
    check(
      issue.milestone?.title.startsWith(wave + " "),
      "wrong post-MVP milestone",
    );
  }
  if (card.status !== "Todo")
    check(isClaimed(issue), "missing assignment to " + owner);
  if (!entry.id) continue;
  check(
    issue.parent_issue_url === byNumber.get(ids[id[0]])?.url,
    "wrong parent",
  );
  check(issue.milestone?.title.startsWith(entry.wave + " "), "wrong milestone");
  for (const label of [entry.priority, "size-" + entry.size])
    check(
      issue.labels.some((l) => l.name === label),
      "missing " + label,
    );

  counts[card.status] = (counts[card.status] ?? 0) + 1;
}
for (const issue of issues) {
  if (
    issue.labels.some((l) => ["epic", "story", "bug"].includes(l.name)) &&
    !expected.has(issue.number)
  )
    failures.push("Unmapped issue #" + issue.number);
}
if (failures.length) throw Error(failures.join("\n"));
console.log(
  epics.length + " epics, " + stories.length + " child issues verified",
  counts,
);
