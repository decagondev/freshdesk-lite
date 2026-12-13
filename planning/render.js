import { waves, stories, epics } from "./load.js";
import issues from "./issues.json" with { type: "json" };
import { writeFileSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
const link = (id) => {
  assert.ok(Number.isInteger(issues[id]), id);
  return `[${id}](https://github.com/decagondev/freshdesk-lite/issues/${issues[id]})`;
};
const out = [
  "# Delivery backlog",
  "",
  "Generated from [planning data](../planning). GitHub tracks live status. IDs link to issues. See the [roadmap](roadmap.md) for scope and sequencing.",
  "",
  "## Epics",
  "",
];
for (const e of epics)
  out.push(`- ${link(e.epic)} **${e.name}** — ${e.outcome}`);
for (const w of waves) {
  out.push("", `## ${w.wave} · ${w.name}`, "", w.exit, "");
  for (const s of stories.filter((s) => s.wave === w.wave)) {
    const article = /^[aeiou]/.test(s.story) ? "an" : "a";
    out.push(
      `### ${link(s.id)} · ${s.feature}`,
      "",
      `${s.priority} · ${s.size} · Epic ${link(s.id[0])} · Requires ${s.deps.map(link).join(", ") || "no earlier story"}`,
      "",
      `As ${article} ${s.story}.`,
      "",
      "- " + s.accept1 + ".",
      "- " + s.accept2 + ".",
      "",
      "**Verify** · " + s.verification + ".",
      "",
    );
  }
}
const path = new URL("../docs/backlog.md", import.meta.url);
const content = out.join("\n").trim() + "\n";
if (process.argv.includes("--check"))
  assert.equal(
    readFileSync(path, "utf8").replaceAll("\r\n", "\n"),
    content,
    "Run node planning/render.js",
  );
else writeFileSync(path, content);
