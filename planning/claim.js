import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { checkMetadata, owner, isClaimed, repository } from "./ticket.js";
import { projectCards } from "./project.js";

export function claim(number, run = execFileSync) {
  assert.ok(
    Number.isSafeInteger(number) && number > 0,
    "Supply the GitHub story number",
  );
  const gh = (...args) => run("gh", args, { encoding: "utf8" }).trim();
  const api = (path, ...args) => JSON.parse(gh("api", path, ...args));
  assert.equal(api("user").login, owner);
  const path = (n) => "repos/" + repository + "/issues/" + n;
  const issue = api(path(number));
  const parentNumber = Number(issue.parent_issue_url?.split("/").at(-1));
  assert.ok(
    Number.isSafeInteger(parentNumber) && parentNumber > 0,
    "Set a parent epic first",
  );
  const parent = api(path(parentNumber));
  checkMetadata(issue, parent);
  const targets = [parentNumber, number];
  const cards = () => {
    const all = projectCards(run);
    return targets.map((n) => {
      const card = all.find((c) => c.number === n);
      assert.ok(
        card?.itemId && ["Todo", "In Progress"].includes(card.status),
        "Check project status for #" + n,
      );
      return card;
    });
  };
  const before = cards();
  // Establish ownership of both cards before changing either status. POST preserves collaborators.
  for (const item of [parent, issue]) {
    if (!isClaimed(item)) {
      const updated = api(
        path(item.number) + "/assignees",
        "-f",
        "assignees[]=" + owner,
      );
      assert.ok(
        isClaimed(updated),
        "GitHub did not assign " + owner + " to #" + item.number,
      );
    }
  }
  for (const card of before) {
    if (card.status === "In Progress") continue;
    gh(
      "project",
      "item-edit",
      "--id",
      card.itemId,
      "--project-id",
      "PVT_kwHOAHRqns4Bvucw",
      "--field-id",
      "PVTSSF_lAHOAHRqns4BvucwzhttilE",
      "--single-select-option-id",
      "47fc9ee4",
    );
  }
  for (const card of cards()) {
    assert.equal(card.status, "In Progress");
    assert.ok(
      isClaimed(api(path(card.number))),
      "Verify owner on #" + card.number,
    );
  }
  return targets;
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const ids = claim(Number(process.argv[2]));
  console.log(
    owner +
      " assigned and In Progress on " +
      ids.map((n) => "#" + n).join(" and "),
  );
}
