import type { Field, Definition } from "./fields.ts";
import type { Answers } from "./answers.ts";
import { Problem } from "./http.ts";
type Choice = Extract<Definition, { kind: "choice" }>;
const live = (f: Field) => f.active && f.visibility !== "hidden";

// Order is structural. Display order may place a child before its parent.
export function orderedChoices(fields: Field[]) {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const choices = fields.filter(
    (f): f is Choice & { id: string; type_id: string } => f.kind === "choice",
  );
  const depths = new Map<string, number>();
  for (const f of choices) {
    let cursor = f,
      depth = 1;
    while (cursor.parent_id) {
      if (++depth > 3)
        throw new Problem(422, "Use at most three levels without cycles.");
      const parent = byId.get(cursor.parent_id);
      if (!parent || parent.kind !== "choice" || parent.type_id !== f.type_id)
        throw new Problem(422, "Choose a parent on this form.");
      cursor = parent;
    }
    depths.set(f.id, depth);
  }
  return choices.sort((a, b) => depths.get(a.id)! - depths.get(b.id)!);
}
export function checkTree(fields: Field[]) {
  const choices = orderedChoices(fields);
  const byId = new Map(choices.map((f) => [f.id, f]));
  for (const f of choices) {
    const parent = f.parent_id ? byId.get(f.parent_id) : undefined;
    if (
      live(f) &&
      parent &&
      (!live(parent) ||
        (f.visibility === "public" && parent.visibility !== "public"))
    )
      throw new Problem(
        422,
        "A dependent field needs a visible parent for the same audience.",
      );
    if (live(f) && !f.options.some((o) => !o.retired))
      throw new Problem(422, "Keep one active choice or retire the field.");
    for (const o of f.options) {
      if (!parent && !o.parent) continue;
      const match = parent?.options.find((p) => p.key === o.parent);
      if (!match || (live(f) && !o.retired && match.retired))
        throw new Problem(
          422,
          "Map each option to an available parent key. Retire child choices first.",
        );
    }
  }
}
export function checkReferences(old: Choice, next: Choice, values: unknown[]) {
  for (const key of values) {
    const before = old.options.find((o) => o.key === key),
      after = next.options.find((o) => o.key === key);
    if (
      !before ||
      !after ||
      before.parent !== after.parent ||
      old.parent_id !== next.parent_id
    )
      throw new Problem(
        422,
        "Keep used keys on their original branch. Retire an option to stop new selections.",
      );
  }
}

// Missing children are cleared on a branch change. An explicit invalid pair is an error,
// so a stale client cannot report success for a selection that wasn't saved.
export function dependentEdits(
  fields: Field[],
  prior: Answers,
  input: Answers,
) {
  const edits = { ...input };
  const proposed = { ...prior, ...edits };
  for (const f of orderedChoices(fields)) {
    if (!live(f) || !f.parent_id) continue;
    const key = proposed[f.id];
    if (key == null) continue;
    const parent = proposed[f.parent_id];
    if (f.options.some((o) => o.key === key && o.parent === parent)) continue;
    if (Object.hasOwn(input, f.id))
      throw new Problem(422, "Choose a matching parent for " + f.label + ".");
    if (Object.hasOwn(edits, f.parent_id)) edits[f.id] = proposed[f.id] = null;
  }
  return edits;
}
