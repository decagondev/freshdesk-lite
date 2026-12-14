import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { ticketId } from "./lifecycle.ts";
import { missing } from "./http.ts";

const query = z
  .object({
    scope: z.enum(["customer", "company"]),
    cursor: z
      .string()
      .regex(/^[1-9]\d{0,9}_[1-9]\d{0,9}$/)
      .transform((s) => s.split("_"))
      .optional(),
  })
  .strict();
const limit = 5;
export function caseHistory(app: FastifyInstance, db: Pool) {
  app.get("/v1/agent/tickets/:id/history", async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    const { scope, cursor } = query.parse(req.query);
    // Both the seed and the matching set come from the staff-visible rows.
    // Keep the first page's upper bound when newer tickets arrive.
    const {
      rows: [row],
    } = await db.query(
      `WITH visible AS NOT MATERIALIZED (
 SELECT t.id,t.number,t.subject,t.status,t.requester_id,t.company_id,c.member_id
 FROM tickets t LEFT JOIN contacts c ON (c.workspace_id,c.author_id)=(t.workspace_id,t.requester_id)
 WHERE t.workspace_id=$1 AND staff_can_read(t.workspace_id,$6,t.group_id,t.assignee_id)
 ), seed AS (SELECT * FROM visible WHERE id=$2),
 related AS (
 SELECT v.id,v.subject,v.number,v.status FROM visible v CROSS JOIN seed s
 WHERE v.id<>s.id AND ($4::bigint IS NULL OR v.number<=$4)
 AND CASE WHEN $3='company' THEN v.company_id=s.company_id
 ELSE v.requester_id=s.requester_id OR v.member_id=s.member_id END
 ), page AS (
 SELECT * FROM related WHERE $5::bigint IS NULL OR number<$5 ORDER BY number DESC LIMIT 6
 )
 SELECT (SELECT count(*)::int FROM related) AS total,
 (SELECT json_agg(page ORDER BY number DESC) FROM page) AS items FROM seed`,
      [
        user.workspace_id,
        ticketId(req.params),
        scope,
        cursor?.[0] ?? null,
        cursor?.[1] ?? null,
        user.id,
      ],
    );
    if (!row) missing();
    const items = row.items ?? [];
    return {
      total: row.total,
      items: items.slice(0, limit),
      next:
        items.length > limit
          ? (cursor?.[0] ?? items[0].number) + "_" + items[limit - 1].number
          : null,
    };
  });
}
