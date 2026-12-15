import { reminderFlag } from "./schedule/waiting.ts";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { ticketTags } from "./tags.ts";
import { actor } from "./identity.ts";
import { tx } from "./database.ts";
import { filters, resolveView, viewRoutes } from "./views.ts";

const cursor = z
  .string()
  .max(80)
  .transform((s) => s.split("_"))
  .pipe(z.tuple([z.iso.datetime({ precision: 6 }), z.uuid()]))
  .optional();
const request = z.union([
  filters.extend({ before: cursor }),
  z.strictObject({
    view: z.uuid(),
    queue: filters.shape.queue.unwrap().optional(),
    before: cursor,
  }),
]);

export function inbox(app: FastifyInstance, db: Pool) {
  viewRoutes(app, db);
  for (const path of ["/v1/agent/tickets", "/v1/agent/export"])
    app.get(path, async (req, res) =>
      tx(db, async (c) => {
        await c.query(
          "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",
        );
        const user = await actor(c, req, ["agent", "admin"]);
        const { before, ...params } = request.parse(req.query);
        const { query, warning, choices, views, selected, answer } =
          await resolveView(c, user, params);
        const { queue, priority, status, q, group, type, tag } = query;
        const download = path === "/v1/agent/export";
        if (download) {
          res
            .header("content-disposition", 'attachment; filename="queue.json"')
            .header("cache-control", "private, no-store");
          if (warning) return [];
        }
        if (warning)
          return {
            ...choices,
            views,
            selected,
            warning,
            counts: { all: 0, mine: 0, unassigned: 0 },
            tickets: [],
            next: null,
          };
        const lookup = /^#?([0-9]+)$/.exec(q);
        const exact = lookup ? lookup[1].replace(/^0+(?=\d)/, "") : null;
        // Same snapshot for the badges and page. Keep the database timestamp precision in the cursor.
        const {
          rows: [result],
        } = await c.query(
          `WITH teams AS (
    SELECT g.id,g.name,EXISTS(SELECT 1 FROM group_members gm WHERE gm.workspace_id=g.workspace_id AND gm.group_id=g.id AND gm.member_id=$2) AS joined
    FROM support_groups g WHERE g.workspace_id=$1 AND g.active
   ), assignments AS MATERIALIZED (
    SELECT DISTINCT group_id,assignee_id FROM tickets WHERE workspace_id=$1 AND NOT $14::boolean
   ), filtered AS NOT MATERIALIZED (
    -- The access function depends on the actor and assignment only. Arrays preserve nulls in both positions.
    SELECT * FROM tickets t WHERE workspace_id=$1 AND NOT EXISTS(SELECT 1 FROM case_merges z WHERE z.workspace_id=t.workspace_id AND z.duplicate_id=t.id) AND ($14::boolean OR ARRAY[t.group_id,t.assignee_id] IN (
      SELECT ARRAY[a.group_id,a.assignee_id] FROM assignments a
      WHERE staff_can_read($1,$2,a.group_id,a.assignee_id)))
      AND ($17::text IS NULL OR t.id IN (SELECT x.ticket_id FROM open_deadlines x
       WHERE x.workspace_id=$1 AND (x.state=$17 OR ($17='paused' AND x.paused_at IS NOT NULL))))
      AND ($12::uuid IS NULL OR type_id=$12)
      AND ($15::uuid IS NULL OR EXISTS(SELECT 1 FROM ticket_answers a
        WHERE a.workspace_id=t.workspace_id AND a.field_id=$15 AND a.ticket_id=t.id
          AND jsonb_hash(a.value)=jsonb_hash($16::jsonb) AND a.value=$16::jsonb))
      AND ($13::uuid IS NULL OR EXISTS(SELECT 1 FROM ticket_tags tt WHERE tt.workspace_id=t.workspace_id AND tt.ticket_id=t.id AND tt.tag_id=$13))
      AND ($10::text IS NULL OR ($10='none' AND group_id IS NULL)
        OR ($10='mine' AND group_id IN (SELECT id FROM teams WHERE joined))
        OR (group_id=$11::uuid AND group_id IN (SELECT id FROM teams)))
      AND ($3::text IS NULL OR status=$3 OR status_id::text=$3) AND ($4::text IS NULL OR priority=$4)
      AND (CASE WHEN $8::text IS NOT NULL THEN number::text=$8 ELSE strpos(lower(subject),lower($9::text))>0 END)
   ), page AS (
    SELECT CASE WHEN $18::boolean THEN (SELECT json_agg(json_build_object(
    'kind',x.kind,'due_at',x.due_at,'paused_at',x.paused_at,'state',x.state,'reason',x.reason,
    'calendar_revision',x.calendar_revision,'policy_revision',x.policy_revision,'minutes',x.minutes)
    ORDER BY x.due_at NULLS LAST,x.kind) FROM open_deadlines x
    WHERE x.workspace_id=t.workspace_id AND x.ticket_id=t.id) END AS deadlines,
    ${reminderFlag},${ticketTags},t.id,t.subject,t.status,t.priority,t.assignee_id,t.version,t.number,t.group_id,g.name AS group_name,d.label AS status_label,
      (t.group_id IS NULL OR coalesce(g.joined,false)) AS eligible,
      to_char(t.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at,
      r.name AS requester,a.name AS assignee
    FROM filtered t
    LEFT JOIN desk_statuses d ON (d.workspace_id,d.id)=(t.workspace_id,t.status_id)
    LEFT JOIN teams g ON g.id=t.group_id
    JOIN members r ON (t.workspace_id,t.requester_id)=(r.workspace_id,r.id)
    LEFT JOIN members a ON (t.workspace_id,t.assignee_id)=(a.workspace_id,a.id)
    WHERE ($5='all' OR ($5='mine' AND t.assignee_id=$2) OR ($5='unassigned' AND t.assignee_id IS NULL))
     AND ($6::timestamptz IS NULL OR (t.updated_at,t.id)<($6,$7::uuid))
    ORDER BY t.updated_at DESC,t.id DESC LIMIT 26
   ) SELECT
   json_build_object('all',count(*),'mine',count(*) FILTER(WHERE assignee_id=$2),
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
            group ?? null,
            group && group !== "mine" && group !== "none" ? group : null,
            type ?? answer?.type ?? null,
            tag ?? null,
            user.staff_scope === "workspace",
            query.field ?? null,
            answer ? JSON.stringify(answer.value) : null,
            query.deadline ?? null,
            choices.clocks,
          ],
        );
        const items = result.items ?? [];
        if (download)
          return items
            .slice(0, 25)
            .map(
              ({
                number,
                subject,
                status,
                priority,
              }: Record<string, unknown>) => ({
                number,
                subject,
                status,
                priority,
              }),
            );
        const last = items[24];
        return {
          ...choices,
          views,
          selected,
          warning,
          counts: result.counts,
          tickets: items.slice(0, 25),
          next: items.length > 25 ? last.updated_at + "_" + last.id : null,
        };
      }),
    );
}
