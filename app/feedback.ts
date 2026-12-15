import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { actor } from "./identity.ts";
import { missing, Problem } from "./http.ts";

const query = z.strictObject({
  team: z.union([z.uuid(), z.literal("none")]).optional(),
  after: z.uuid().optional(),
});

// A single snapshot keeps the group totals, cursor and page in the same visibility scope.
// The outside-groups exception is for ticket work only. It never grants comment access.
export function feedbackRoutes(app: FastifyInstance, db: Pool) {
  app.get("/v1/agent/feedback", async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    if (user.role !== "admin" && user.staff_scope !== "lead")
      throw new Problem(403, "Supervisor access required.");
    const { team, after } = query.parse(req.query);
    const {
      rows: [report],
    } = await db.query(
      `WITH visible AS MATERIALIZED (
 SELECT s.id,s.ticket_id,t.number,s.answered_at,s.score,s.invalidated_at,coalesce(t.group_id::text,'none') AS team,g.name
 FROM surveys s JOIN tickets t ON (s.workspace_id,s.ticket_id)=(t.workspace_id,t.id)
 JOIN members viewer ON viewer.workspace_id=t.workspace_id AND viewer.id=$2
 LEFT JOIN support_groups g ON (t.workspace_id,t.group_id)=(g.workspace_id,g.id)
 WHERE s.workspace_id=$1 AND s.answered_at IS NOT NULL
 AND staff_can_read(t.workspace_id,viewer.id,t.group_id,t.assignee_id)
 AND (viewer.role='admin' OR (viewer.staff_scope='lead' AND g.active AND EXISTS(
 SELECT 1 FROM group_members gm WHERE gm.workspace_id=t.workspace_id AND gm.member_id=viewer.id AND gm.group_id=t.group_id AND gm.lead)))
 ), totals AS (
 SELECT team,name,count(*) FILTER(WHERE invalidated_at IS NULL)::int AS rated,
 count(*) FILTER(WHERE invalidated_at IS NULL AND score>=4)::int AS satisfied
 FROM visible GROUP BY team,name
 ), filtered AS (SELECT * FROM visible WHERE $3::text IS NULL OR team=$3),
 page AS (SELECT f.* FROM filtered f WHERE $4::uuid IS NULL OR (f.answered_at,f.id)<
 (SELECT answered_at,id FROM filtered WHERE id=$4)
 ORDER BY f.answered_at DESC,f.id DESC LIMIT 26)
 SELECT coalesce((SELECT json_agg(totals ORDER BY name,team) FROM totals),'[]') AS teams,
 ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM filtered WHERE id=$4)) AS valid,
 coalesce((SELECT json_agg(row_to_json(entry) ORDER BY entry.answered_at DESC,entry.id DESC)
 FROM (SELECT p.*,s.comment FROM page p JOIN surveys s ON s.workspace_id=$1 AND s.id=p.id) entry),'[]') AS items`,
      [user.workspace_id, user.id, team ?? null, after ?? null],
    );
    if (!report.valid) missing();
    return {
      teams: report.teams,
      items: report.items.slice(0, 25),
      next: report.items.length > 25 ? report.items[24].id : null,
    };
  });
}
