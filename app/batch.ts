import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor, type Actor } from "./identity.ts";
import { tx } from "./database.ts";
import { Problem } from "./http.ts";
import type { Command } from "./commands.ts";
import { assignment } from "./assignment.ts";
import { allowed, type Ticket } from "./lifecycle.ts";
import { checkCompletion } from "./completion.ts";
import { tagChanges, tagPlan } from "./tags.ts";

const uuid = z.uuid().toLowerCase();
const item = z.strictObject({ id: uuid, version: z.number().int().positive() });
export const selection = z.strictObject({
  items: z
    .array(item)
    .min(1)
    .max(25)
    .refine((a) => new Set(a.map((i) => i.id)).size === a.length),
  change: z.union([
    z.strictObject({ assignee_id: uuid.nullable() }),
    z.strictObject({ tags: tagChanges }),
    z.strictObject({ status: z.literal("closed") }),
  ]),
});
export type Batch = z.infer<typeof selection>;
export function supervisor(user: Actor) {
  if (user.role !== "admin" && user.staff_scope !== "lead")
    throw new Problem(403, "A supervisor is required.");
}
// An outside-group exception allows reading. It does not confer team management.
export async function managed(
  ctx: Command,
  item: Batch["items"][number],
  lock = false,
) {
  const { c, user } = ctx;
  const {
    rows: [ticket],
  } = await c.query<
    Pick<
      Ticket,
      | "id"
      | "number"
      | "version"
      | "status"
      | "assignee_id"
      | "group_id"
      | "type_id"
    >
  >(
    `SELECT t.id,t.number,t.version,t.status,t.assignee_id,t.group_id,t.type_id FROM tickets t
 WHERE t.workspace_id=$1 AND t.id=$2 AND staff_can_read(t.workspace_id,$3,t.group_id,t.assignee_id)
 AND ($4 OR EXISTS(SELECT 1 FROM group_members gm JOIN support_groups g ON (gm.workspace_id,gm.group_id)=(g.workspace_id,g.id)
 WHERE gm.workspace_id=t.workspace_id AND gm.group_id=t.group_id AND gm.member_id=$3 AND gm.lead AND g.active)) ${lock ? "FOR UPDATE OF t" : ""}`,
    [user.workspace_id, item.id, user.id, user.role === "admin"],
  );
  return ticket;
}
export async function assess(
  ctx: Command,
  entry: Batch["items"][number],
  change: Batch["change"],
) {
  const t = await managed(ctx, entry);
  if (!t) return { ...entry, state: "unavailable", reason: "Unavailable" };
  const row = { ...entry, number: t.number };
  if (t.version !== entry.version)
    return { ...row, state: "stale", reason: "Refresh this ticket" };
  if (t.status === "closed")
    return { ...row, state: "closed", reason: "Already closed" };
  const w = ctx.user.workspace_id;
  const skip = { ...row, state: "unchanged", reason: "No change" };
  try {
    if ("status" in change) {
      if (!allowed[t.status].includes("closed"))
        return { ...row, state: "blocked", reason: "Resolve first" };
      await checkCompletion(ctx, t.id, t.type_id, "closed", true);
      return { ...row, state: "eligible", reason: "Close resolved ticket" };
    }
    if ("assignee_id" in change) {
      if (t.assignee_id === change.assignee_id) return skip;
      await assignment(ctx.c, w, t, change, true);
      const name = change.assignee_id
        ? (
            await ctx.c.query(
              "SELECT name FROM members WHERE workspace_id=$1 AND id=$2",
              [w, change.assignee_id],
            )
          ).rows[0].name
        : null;
      return {
        ...row,
        state: "eligible",
        reason: name ? "Assign to " + name : "Remove owner",
      };
    }
    const { removed, additions } = await tagPlan(ctx, t.id, change.tags);
    if (!removed.length && !additions.size) return skip;
    const { rows } = await ctx.c.query(
      "SELECT normalized,label FROM workspace_tags WHERE workspace_id=$1",
      [w],
    );
    const known = new Map(rows.map((r) => [r.normalized, r.label]));
    if (
      rows.length + [...additions.keys()].filter((k) => !known.has(k)).length >
      500
    )
      throw new Problem(422, "No room for new tags.");
    const effects = [
      ...[...additions].map(([k, v]) => "Add " + (known.get(k) ?? v)),
      ...removed.map((r) => "Remove " + r.label),
    ];
    return { ...row, state: "eligible", reason: effects.join(" · ") };
  } catch (e) {
    if (!(e instanceof Problem)) throw e;
    return { ...row, state: "blocked", reason: e.message };
  }
}
export function batchRoutes(app: FastifyInstance, db: Pool) {
  app.post("/v1/agent/batch/preview", async (req) => {
    const input = selection.parse(req.body);
    return tx(db, async (c) => {
      await c.query(
        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",
      );
      const user = await actor(c, req, ["admin", "agent"]);
      supervisor(user);
      const rows = [];
      const counts: Record<string, number> = {
        eligible: 0,
        closed: 0,
        stale: 0,
        unavailable: 0,
        blocked: 0,
        unchanged: 0,
      };
      for (const entry of input.items) {
        const row = await assess(
          { c, user, trace: req.id },
          entry,
          input.change,
        );
        rows.push(row);
        counts[row.state]++;
      }
      return { rows, counts };
    });
  });
}
