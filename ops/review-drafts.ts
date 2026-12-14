import { z } from "zod";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const grade = z.number().int().min(0).max(2);
const marks = z
  .object({
    support: grade,
    relevance: grade,
    tone: grade,
    nextAction: grade,
    seconds: z.number().positive(),
  })
  .strict();
const ballot = z
  .object({
    reviewer: z.string().trim().min(1),
    run: z.string(),
    scores: z.array(
      z.object({ id: z.string(), candidate: marks, canned: marks }).strict(),
    ),
  })
  .strict();
const dimensions = ["support", "relevance", "tone", "nextAction"] as const;
export function reconcile(
  run: string,
  ids: string[],
  first: unknown,
  second: unknown,
) {
  const a = ballot.parse(first),
    b = ballot.parse(second);
  if (
    !ids.length ||
    new Set(ids).size !== ids.length ||
    a.reviewer.toLowerCase() === b.reviewer.toLowerCase()
  )
    throw Error("Two different reviewers and unique result IDs required.");
  const [one, two] = [a, b].map((sheet) => {
    const entries = new Map(sheet.scores.map((s) => [s.id, s]));
    if (
      sheet.run !== run ||
      sheet.scores.length !== ids.length ||
      entries.size !== ids.length ||
      ids.some((id) => !entries.has(id))
    )
      throw Error("Missing, duplicate or mismatched results.");
    return entries;
  });
  let matches = 0,
    total = 0;
  const resolve: string[] = [];
  const totals = {
    candidate: { points: 0, seconds: 0 },
    canned: { points: 0, seconds: 0 },
  };
  for (const id of ids) {
    for (const arm of ["candidate", "canned"] as const) {
      const l = one.get(id)![arm],
        r = two.get(id)![arm];
      totals[arm].seconds += l.seconds + r.seconds;
      for (const d of dimensions) {
        total++;
        totals[arm].points += l[d] + r[d];
        if (l[d] === r[d]) matches++;
        else resolve.push(id + "." + arm + "." + d);
      }
    }
  }
  return {
    run,
    matches,
    total,
    agreement: matches / total,
    totals,
    resolve,
    decision: "disabled",
  };
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const raw = readFileSync(".local/draft-review.json", "utf8");
  const run = createHash("sha256").update(raw).digest("hex");
  const ids = (JSON.parse(raw).review as { id: string }[]).map((row) => row.id);
  const files = process.argv.slice(2);
  if (!files.length) {
    const empty = {
      support: null,
      relevance: null,
      tone: null,
      nextAction: null,
      seconds: null,
    };
    writeFileSync(
      ".local/blank-draft-scores.json",
      JSON.stringify(
        {
          reviewer: "",
          run,
          scores: ids.map((id) => ({ id, candidate: empty, canned: empty })),
        },
        null,
        2,
      ),
    );
    console.log(
      "Blank score sheet in .local. Independent review pending. Drafts remain disabled.",
    );
  } else {
    if (files.length !== 2)
      throw Error("Supply two independently completed score sheets.");
    const [a, b] = files.map((f) => JSON.parse(readFileSync(f, "utf8")));
    const result = reconcile(run, ids, a, b);
    writeFileSync(
      ".local/draft-agreement.json",
      JSON.stringify(result, null, 2),
    );
    console.log(
      result.matches,
      "of",
      result.total,
      "marks agree.",
      result.resolve.length,
      "differences to resolve. Drafts remain disabled.",
    );
  }
}
