import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { actor, type Actor } from "./identity.ts";
import { command } from "./commands.ts";
import { ticketId, type Ticket } from "./lifecycle.ts";
import { missing, Problem } from "./http.ts";
import { audit } from "./audit.ts";

export const relatedNumber = z.number().int().positive().max(2147483647);
export const linkReason = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .regex(/^[^\x00]*$/);
const edit = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("link"),
    number: relatedNumber,
    reason: linkReason,
  }),
  z.strictObject({
    action: z.literal("unlink"),
    number: relatedNumber,
    reason: linkReason,
    reference: z.uuid(),
  }),
]);

// Lock in the same order even when the other ticket initiates the operation.
export async function casePair(
  c: PoolClient,
  user: Actor,
  id: string,
  number: number,
  lock: "share" | "update" | "none",
) {
  const { rows } = await c.query<Ticket>(
    `SELECT * FROM tickets WHERE workspace_id=$1 AND (id=$2 OR number=$3)
 AND staff_can_read(workspace_id,$4,group_id,assignee_id) ORDER BY id
 ${lock === "none" ? "" : lock === "update" ? "FOR UPDATE" : "FOR SHARE"}`,
    [user.workspace_id, id, number, user.id],
  );
  const source = rows.find((row) => row.id === id.toLowerCase()) ?? missing();
  const target = rows.find((row) => row.number === number) ?? missing();
  if (source.id === target.id)
    throw new Problem(422, "Choose a different ticket.");
  return { source, target, first: rows[0].id, second: rows[1].id };
}
export function linkRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/tickets/:id/links";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin", "agent"]),
      id = ticketId(req.params);
    const {
      rows: [result],
    } = await db.query(
      `WITH visible AS NOT MATERIALIZED (
 SELECT id,number,subject,status FROM tickets WHERE workspace_id=$1 AND staff_can_read(workspace_id,$2,group_id,assignee_id)
 ), linked AS (
 SELECT t.id,t.number,t.subject,t.status,l.id AS reference,l.reason,l.created_at
 FROM case_links l JOIN visible t ON t.id=CASE WHEN l.first_id=$3 THEN l.second_id ELSE l.first_id END
 WHERE l.workspace_id=$1 AND (l.first_id=$3 OR l.second_id=$3) AND l.removed_at IS NULL)
 SELECT coalesce((SELECT json_agg(linked ORDER BY number) FROM linked),'[]') AS links FROM visible WHERE id=$3`,
      [user.workspace_id, user.id, id],
    );
    return result ?? missing();
  });
  app.post(path, async (req) => {
    const id = ticketId(req.params),
      input = edit.parse(req.body);
    let pair: Awaited<ReturnType<typeof casePair>>;
    return command(
      db,
      req,
      ["admin", "agent"],
      "case.links:" + id,
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id,
          keys = [w, pair.first, pair.second];
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,65))", [
          keys.join(":"),
        ]);
        const params = [...keys, user.id, input.reason];
        if (input.action === "unlink") {
          const { rowCount } = await c.query(
            `UPDATE case_links SET removed_at=clock_timestamp(),removed_by=$4,removal_reason=$5
 WHERE workspace_id=$1 AND first_id=$2 AND second_id=$3 AND id=$6 AND removed_at IS NULL`,
            [...params, input.reference],
          );
          if (!rowCount)
            throw new Problem(409, "Link changed. Refresh before removing.");
          await audit(c, trace, w, user.id, "case.unlinked", input.reference);
          return { reference: input.reference, linked: false };
        }
        const {
          rows: [existing],
        } = await c.query(
          "SELECT id,reason FROM case_links WHERE workspace_id=$1 AND first_id=$2 AND second_id=$3 AND removed_at IS NULL",
          keys,
        );
        if (existing) {
          if (existing.reason !== input.reason)
            throw new Problem(
              409,
              "Already linked. Review the existing reason.",
            );
          return { reference: existing.id, linked: true };
        }
        const {
          rows: [row],
        } = await c.query(
          "INSERT INTO case_links(workspace_id,first_id,second_id,created_by,reason) VALUES($1,$2,$3,$4,$5) RETURNING id",
          params,
        );
        await audit(c, trace, w, user.id, "case.linked", row.id);
        return { reference: row.id, linked: true };
      },
      async ({ c, user }) => {
        pair = await casePair(c, user, id, input.number, "share");
      },
    );
  });
}
