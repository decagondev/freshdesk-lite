import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { priority, status } from "./lifecycle.ts";

const filters = z
  .object({
    queue: z.enum(["mine", "unassigned", "all"]).default("all"),
    q: z
      .string()
      .trim()
      .max(160)
      .regex(/^[^\x00\r\n]*$/)
      .default(""),
    priority: priority.optional(),
    status: status.optional(),
    before: z
      .string()
      .max(80)
      .transform((s) => s.split("_"))
      .pipe(z.tuple([z.iso.datetime({ precision: 6 }), z.uuid()]))
      .optional(),
  })
  .strict();

export function inbox(app: FastifyInstance, db: Pool) {
  app.get("/v1/agent/tickets", async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    const { queue, priority, status, before, q } = filters.parse(req.query);
    const lookup = /^#?([0-9]+)$/.exec(q);
    const exact = lookup ? lookup[1].replace(/^0+(?=\d)/, "") : null;
    // Same snapshot for the badges and page. Keep the database timestamp precision in the cursor.
    const {
      rows: [result],
    } = await db.query(
      `WITH filtered AS NOT MATERIALIZED (
    SELECT * FROM tickets WHERE workspace_id=$1
      AND ($3::text IS NULL OR status=$3) AND ($4::text IS NULL OR priority=$4)
      AND (CASE WHEN $8::text IS NOT NULL THEN number::text=$8 ELSE strpos(lower(subject),lower($9::text))>0 END)
   ), page AS (
    SELECT t.id,t.subject,t.status,t.priority,t.assignee_id,t.version,t.number,
      to_char(t.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at,
      r.name AS requester,a.name AS assignee
    FROM filtered t
    JOIN members r ON (t.workspace_id,t.requester_id)=(r.workspace_id,r.id)
    LEFT JOIN members a ON (t.workspace_id,t.assignee_id)=(a.workspace_id,a.id)
    WHERE ($5='all' OR ($5='mine' AND t.assignee_id=$2) OR ($5='unassigned' AND t.assignee_id IS NULL))
     AND ($6::timestamptz IS NULL OR (t.updated_at,t.id)<($6,$7::uuid))
    ORDER BY t.updated_at DESC,t.id DESC LIMIT 26
   ) SELECT json_build_object('all',count(*),'mine',count(*) FILTER(WHERE assignee_id=$2),
    'unassigned',count(*) FILTER(WHERE assignee_id IS NULL)) AS counts,
    (SELECT json_agg(p ORDER BY p.updated_at DESC,p.id DESC) FROM page p) AS items
    FROM filtered`,
      [
        user.workspace_id,
        user.id,
        status ?? null,
        priority ?? null,
        queue,
        before?.[0] ?? null,
        before?.[1] ?? null,
        exact,
        q,
      ],
    );
    const items = result.items ?? [];
    const last = items[24];
    return {
      counts: result.counts,
      tickets: items.slice(0, 25),
      next: items.length > 25 ? last.updated_at + "_" + last.id : null,
    };
  });
}
