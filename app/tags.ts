import { z } from "zod";
import type { Command } from "./commands.ts";
import { Problem } from "./http.ts";

const display = (s: string) => s.normalize("NFC").trim().replace(/\s+/gu, " ");
const normalize = (s: string) =>
  s.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ");
const tag = z
  .string()
  .max(160)
  .transform(display)
  .pipe(z.string().min(1).max(40))
  .refine((s) => !/[\p{C},]/u.test(normalize(s)) && normalize(s).length > 0);
export const tagChanges = z
  .strictObject({
    add: z.array(tag).max(12).default([]),
    remove: z.array(tag).max(12).default([]),
  })
  .refine((x) => x.add.length + x.remove.length > 0);
export async function tagPlan(
  { c, user }: Command,
  ticket: string,
  delta: z.infer<typeof tagChanges>,
) {
  const w = user.workspace_id;
  const { rows } = await c.query(
    `SELECT g.id,g.normalized,g.label FROM ticket_tags t JOIN workspace_tags g ON (g.workspace_id,g.id)=(t.workspace_id,t.tag_id)
 WHERE t.workspace_id=$1 AND t.ticket_id=$2 ORDER BY g.normalized`,
    [w, ticket],
  );
  const current = new Map(rows.map((r) => [r.normalized, r]));
  const remove = new Set(delta.remove.map(normalize));
  const additions = new Map<string, string>();
  for (const label of delta.add) {
    const key = normalize(label);
    if (remove.has(key))
      throw new Problem(422, "Choose either add or remove for each tag.");
    if (!current.has(key) && !additions.has(key)) additions.set(key, label);
  }
  const removed = rows.filter((r) => remove.has(r.normalized));
  if (rows.length - removed.length + additions.size > 12)
    throw new Problem(422, "Use up to 12 tags per ticket.");
  return { removed, additions };
}
export async function changeTags(
  ctx: Command,
  ticket: string,
  delta: z.infer<typeof tagChanges>,
) {
  const { c, user } = ctx,
    w = user.workspace_id;
  const { removed, additions } = await tagPlan(ctx, ticket, delta);
  if (removed.length)
    await c.query(
      "DELETE FROM ticket_tags WHERE workspace_id=$1 AND ticket_id=$2 AND tag_id=ANY($3::uuid[])",
      [w, ticket, removed.map((r) => r.id)],
    );
  const added: string[] = [];
  if (additions.size) {
    // Serialize directory allocation only, leaving ordinary ticket saves independent.
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,36))", [w]);
    for (const [key, label] of additions) {
      const {
        rows: [tag],
      } = await c.query(
        `WITH inserted AS (
 INSERT INTO workspace_tags(workspace_id,normalized,label)
 SELECT $1,$2,$3 WHERE (SELECT count(*) FROM workspace_tags WHERE workspace_id=$1)<500
 ON CONFLICT DO NOTHING RETURNING id,label)
 SELECT * FROM inserted UNION ALL SELECT id,label FROM workspace_tags WHERE workspace_id=$1 AND normalized=$2`,
        [w, key, label],
      );
      if (!tag)
        throw new Problem(
          422,
          "Choose an existing tag. This workspace has 500 tags.",
        );
      await c.query(
        "INSERT INTO ticket_tags(workspace_id,ticket_id,tag_id) VALUES($1,$2,$3)",
        [w, ticket, tag.id],
      );
      added.push(tag.label);
    }
  }
  return { added, removed: removed.map((r) => r.label) };
}
export const ticketTags = `COALESCE((SELECT json_agg(g.label ORDER BY g.normalized) FROM ticket_tags tt
 JOIN workspace_tags g ON (g.workspace_id,g.id)=(tt.workspace_id,tt.tag_id)
 WHERE tt.workspace_id=t.workspace_id AND tt.ticket_id=t.id),'[]') AS tags`;
