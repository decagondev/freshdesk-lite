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
    return new Map(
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
const snapshot = {
  date: new Date().toISOString().slice(0, 10),
  source: live ? "GitHub issues" : "Merge history",
  waves,
  epics,
  stories: work,
  ids,
  next,
};
writeFileSync(
  "site/content.js",
  "window.JOURNAL = " +
    JSON.stringify(snapshot).replaceAll("<", "\\u003c") +
    ";\n",
);
console.log("Exported", work.length, "stories from", snapshot.source);
