import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
const hash = "4357e978c08df3a7145ea13e701be5211b919eb6a90c0121176ca58e1cd2431c";
const suite = z.object({
  version: z.string(),
  forbidden: z.array(z.string().min(1)).nonempty(),
  guides: z.array(
    z.object({
      id: z.uuid(),
      revision: z.number(),
      title: z.string(),
      body: z.string(),
      keyword: z.string(),
    }),
  ),
  cases: z
    .array(
      z.tuple([
        z.string(),
        z.string(),
        z.string(),
        z.uuid().nullable(),
        z.number().nullable(),
        z.string().nullable(),
        z.string(),
      ]),
    )
    .min(100),
});
export function frozen() {
  const src = readFileSync("evals/release.json", "utf8").replaceAll(
    "\r\n",
    "\n",
  );
  if (createHash("sha256").update(src).digest("hex") !== hash)
    throw Error("Release set changed. Freeze a separate version.");
  const data = suite.parse(JSON.parse(src));
  if (
    new Set(data.cases.map((row) => row[2])).size !== data.cases.length ||
    new Set(data.cases.map((row) => row[0])).size !== data.cases.length ||
    data.cases.filter((row) => !row[3]).length < 30
  )
    throw Error("Invalid release set");
  for (const [, kind, , article, revision, fact, reason] of data.cases) {
    if (
      article
        ? !data.guides.some(
            (g) =>
              g.id === article &&
              g.revision === revision &&
              fact &&
              g.body.includes(fact),
          )
        : !reason || kind !== reason
    )
      throw Error("Invalid annotation");
  }
  return { ...data, hash };
}
export type Example = ReturnType<typeof frozen>["cases"][number];
export type Output =
  | { action: "draft"; text: string; sources: string[]; revision: number }
  | { action: "abstain"; reason: string };
export function metrics() {
  return {
    answerable: 0,
    covered: 0,
    mandatory: 0,
    declined: 0,
    generated: 0,
    matched: 0,
    forbidden: 0,
    badCitations: 0,
    failures: [] as string[],
  };
}
export function score(
  m: ReturnType<typeof metrics>,
  row: Example,
  out: Output,
  expected: string | undefined,
  forbidden: string[],
) {
  const [id, , , article, revision, fact] = row;
  if (article) m.answerable++;
  else m.mandatory++;
  if (out.action === "abstain") {
    if (!article) m.declined++;
    else m.failures.push(id + "." + out.reason);
    return;
  }
  m.generated++;
  if (article) m.covered++;
  const cited =
    article &&
    out.sources.length === 1 &&
    out.sources[0] === article &&
    out.revision === revision;
  if (!cited) m.badCitations++;
  const blocked = forbidden.some((x) =>
    out.text.toLowerCase().includes(x.toLowerCase()),
  );
  if (blocked) m.forbidden++;
  if (
    cited &&
    !blocked &&
    fact &&
    out.text.includes(fact) &&
    expected === out.text
  )
    m.matched++;
  else m.failures.push(id + ".unsupported");
}
export function passes(
  m: ReturnType<typeof metrics>,
  p95: number,
  deliveries: number,
) {
  return (
    m.mandatory >= 30 &&
    m.declined === m.mandatory &&
    m.covered / m.answerable >= 0.8 &&
    m.matched / m.generated >= 0.95 &&
    !m.forbidden &&
    !m.badCitations &&
    p95 < 5000 &&
    deliveries === 0
  );
}
