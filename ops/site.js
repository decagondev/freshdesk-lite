// Export public-facing fields only. No raw API responses, issue descriptions or contacts.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { waves, stories, epics } from "../planning/load.js";
import ids from "../planning/issues.json" with { type: "json" };
const text = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const live = process.argv.includes("--github");
function states() {
  if (live) {
    const issues = JSON.parse(
      execFileSync(
        "gh",
        [
          "api",
          "--paginate",
          "--slurp",
          "repos/decagondev/freshdesk-lite/issues?state=all&per_page=100",
        ],
        { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
      ),
    );
    const byIssue = new Map(
      issues
        .flat()
        .map((i) => [
          i.number,
          i.state_reason === "completed"
            ? "Done"
            : i.state === "open"
              ? "Open"
              : "Deferred",
        ]),
    );
    const cards = JSON.parse(
      execFileSync(
        "gh",
        [
          "project",
          "item-list",
          "15",
          "--owner",
          "decagondev",
          "--limit",
          "1000",
          "--format",
          "json",
          "--jq",
          '[.items[] | select(.content.repository=="decagondev/freshdesk-lite" and .content.type=="Issue") | {number:.content.number,status:.status}]',
        ],
        { encoding: "utf8" },
      ),
    );
    if (cards.length === 0) throw Error("Project data missing");
    for (const card of cards)
      if (card.status === "In Progress" && byIssue.get(card.number) === "Open")
        byIssue.set(card.number, "In Progress");
    return byIssue;
  }
  // CI can also build without user credentials from a full merge history.
  const log = execFileSync(
    "git",
    ["log", "--first-parent", "--format=%s", "HEAD"],
    { encoding: "utf8" },
  );
  const merged = new Set(
    [...log.matchAll(/^Merge pull request #\d+ from decagondev\/(\d+)-/gm)].map(
      (m) => Number(m[1]),
    ),
  );
  return new Map(
    stories.map((s) => [
      ids[s.id],
      s.wave === "B0" || merged.has(ids[s.id]) ? "Done" : "Open",
    ]),
  );
}
const status = states();
const work = stories.map((s) => {
  const number = ids[s.id];
  if (!status.has(number)) throw Error("Missing story " + s.id);
  return { ...s, number, status: status.get(number) };
});
const handover = text("DEVLOG.md")
  .split("## Current handover")[1]
  .split(/\n## /)[0];
const next = handover
  .split("\n")
  .find((line) => line.includes("**Next**"))
  ?.split(" · ")
  .slice(1)
  .join(" · ");
const entries = text("DEVLOG.md")
  .split(/^## /m)
  .flatMap((block) => {
    const [heading, ...lines] = block.trim().split("\n");
    if (!/^\d{4}-\d\d-\d\d · /.test(heading)) return [];
    const [date, ...labels] = heading.split(" · ");
    const issue = Number(heading.match(/\[#(\d+)\]/)?.[1] ?? ids[labels[0]]);
    if (issue) labels.shift();
    const bullets = lines
      .filter((l) => l.startsWith("- "))
      .map((l) => l.slice(2));
    return [{ date, title: labels.join(" · "), issue: issue || null, bullets }];
  });
function table(file, heading) {
  const lines = text(file).split("\n");
  const start = lines.findIndex((l) => l.startsWith("| " + heading + " |"));
  if (start < 0) throw Error("Missing table " + heading);
  const rows = [];
  for (let i = start + 2; lines[i]?.startsWith("|"); i++)
    rows.push(
      lines[i]
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    );
  return rows;
}
const register = "BUGS_AND_MITIGATIONS.md";
const defects = table(register, "ID").map((row) => {
  const section = text(register)
    .split("### " + row[0] + " · ")[1]
    ?.split("\n\n")[1];
  return { row, section };
});
const snapshot = {
  defects,
  risks: table(register, "Risk"),
  limits: table(register, "ID | Current boundary"),
  gates: table("docs/quality.md", "Wave"),
  modules: table("docs/architecture.md", "Module"),
  mail: JSON.parse(text("evals/thread.json")).cases.length,
  drafts: JSON.parse(text("evals/draft.json")).length,
  entries,
  date: new Date().toISOString().slice(0, 10),
  source: live ? "GitHub issues and board" : "Merge history",
  waves,
  epics,
  stories: work,
  ids,
  next,
};
if (process.argv.includes("--json"))
  process.stdout.write(JSON.stringify(snapshot));
else {
  writeFileSync(
    "site/content.js",
    "window.JOURNAL = " +
      JSON.stringify(snapshot).replaceAll("<", "\\u003c") +
      ";\n",
  );
  console.log("Exported", work.length, "stories from", snapshot.source);
}
