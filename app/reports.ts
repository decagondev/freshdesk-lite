import { withClient, servicePath } from "./integration/clients.ts";
import { versioned, pageOf, csv } from "./report-export.ts";
import { outcomes } from "./outcomes.ts";
import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import type { FastifyInstance } from "fastify";
import { tx } from "./database.ts";
import { actor } from "./identity.ts";
import { command } from "./commands.ts";
import { audit } from "./audit.ts";
import { Problem } from "./http.ts";

const date = z.iso.date().refine((s) => s >= "2000-01-01" && s <= "2099-12-31");
const dimension = z.uuid().or(z.literal("none"));
export const period = z
  .strictObject({
    from: date,
    to: date,
    zone: z.string().regex(/^[A-Za-z][A-Za-z0-9_+\/-]{0,79}$/),
    team: dimension.optional(),
    type: dimension.optional(),
    product: z
      .union([
        z.literal("none"),
        z.string().regex(/^[a-f0-9-]{36}:[a-z][a-z0-9_-]{0,39}$/),
      ])
      .optional(),
  })
  .refine(
    (p) =>
      p.from <= p.to && Date.parse(p.to) - Date.parse(p.from) < 93 * 86400000,
  );
export type Period = z.infer<typeof period>;
export type Row = {
  kind: "all" | "day" | "team" | "type" | "product";
  key: string;
  label: string;
  volume: number;
  workload: number;
  unassigned: number;
};

// One base row per ticket. Never join the event stream into the counts.
// Product uses the unique visible, filterable choice label on the current type.
const cohort = `WITH candidates AS MATERIALIZED (
 SELECT t.*, (t.created_at AT TIME ZONE $5)::date AS day
 FROM tickets t WHERE t.workspace_id=$1 AND NOT EXISTS(SELECT 1 FROM case_merges z WHERE z.workspace_id=t.workspace_id AND z.duplicate_id=t.id)
 AND t.created_at >= ($3::date-1)::timestamp AT TIME ZONE 'UTC'
 AND t.created_at < ($4::date+2)::timestamp AT TIME ZONE 'UTC'
 AND (t.created_at AT TIME ZONE $5)::date BETWEEN $3::date AND $4::date
), permitted AS MATERIALIZED (
 SELECT ARRAY[p.group_id,p.assignee_id] AS pair FROM (SELECT DISTINCT group_id,assignee_id FROM candidates) p
 WHERE CASE WHEN $2::uuid IS NULL THEN $9::uuid IS NULL OR p.group_id=$9 ELSE staff_can_read($1,$2,p.group_id,p.assignee_id) END
), classified AS (
 SELECT t.*,coalesce(t.group_id::text,'none') AS team,coalesce(g.name,'No group') AS team_name,
 coalesce(t.type_id::text,'none') AS type,coalesce(k.name,'No type') AS type_name,
 coalesce(f.id::text||':'||(opt->>'key'),'none') AS product,
 coalesce(k.name||' / '||(opt->>'label'),'No current product') AS product_name
 FROM candidates t
 LEFT JOIN support_groups g ON (g.workspace_id,g.id)=(t.workspace_id,t.group_id)
 LEFT JOIN ticket_types k ON (k.workspace_id,k.id)=(t.workspace_id,t.type_id)
 LEFT JOIN ticket_fields f ON (f.workspace_id,f.type_id)=(t.workspace_id,t.type_id) AND k.active
 AND lower(f.definition->>'label')='product' AND f.definition->>'kind'='choice'
 AND f.definition->>'filterable'='true' AND f.definition->>'active'='true' AND f.definition->>'visibility'<>'hidden'
 LEFT JOIN ticket_answers a ON (a.workspace_id,a.ticket_id,a.field_id)=(t.workspace_id,t.id,f.id)
 LEFT JOIN LATERAL (SELECT opt FROM jsonb_array_elements(f.definition->'options') opt
 WHERE (opt->>'key')=(a.value#>>'{}') AND coalesce(opt->>'retired','false')='false' LIMIT 1) options ON true
 WHERE ARRAY[t.group_id,t.assignee_id] IN (SELECT pair FROM permitted)
), selected AS MATERIALIZED (
 SELECT * FROM classified WHERE ($6::text IS NULL OR team=$6) AND ($7::text IS NULL OR type=$7) AND ($8::text IS NULL OR product=$8)
)`;
const counts = `summary AS (
 SELECT CASE WHEN grouping(day)=0 THEN 'day' WHEN grouping(team)=0 THEN 'team' WHEN grouping(type)=0 THEN 'type'
 WHEN grouping(product)=0 THEN 'product' ELSE 'all' END AS kind,
 coalesce(to_char(day,'YYYY-MM-DD'),team,type,product,'all') AS key,
 coalesce(to_char(day,'YYYY-MM-DD'),team_name,type_name,product_name,'All requests') AS label,
 count(*)::int AS volume,count(*) FILTER(WHERE status IN ('open','pending'))::int AS workload,
 count(*) FILTER(WHERE status IN ('open','pending') AND assignee_id IS NULL)::int AS unassigned
 FROM selected GROUP BY GROUPING SETS ((),(day),(team,team_name),(type,type_name),(product,product_name))
), dates AS (SELECT to_char($3::date+n,'YYYY-MM-DD') AS day FROM generate_series(0,$4::date-$3::date) n)
 SELECT * FROM summary UNION ALL SELECT 'day',day,day,0,0,0 FROM dates d WHERE NOT EXISTS
 (SELECT 1 FROM summary WHERE kind='day' AND key=d.day) ORDER BY kind,label,key`;

async function report(
  c: PoolClient,
  w: string,
  viewer: { member: string } | { group: string | null },
  p: Period,
) {
  const enabled = (
    await c.query("SELECT reporting FROM workspaces WHERE id=$1", [w])
  ).rows[0].reporting;
  if (!enabled) return { enabled: false as const, rows: [] };
  if (
    !(await c.query("SELECT 1 FROM pg_timezone_names WHERE name=$1", [p.zone]))
      .rowCount
  )
    throw new Problem(400, "Use a named time zone such as Europe/London.");
  const args = [
    w,
    "member" in viewer ? viewer.member : null,
    p.from,
    p.to,
    p.zone,
    p.team ?? null,
    p.type ?? null,
    p.product ?? null,
    "group" in viewer ? viewer.group : null,
  ];
  // Use one snapshot for totals and measures, including a service client request.
  const {
    rows: [data],
  } = await c.query<{
    rows: Row[];
    measures: Parameters<typeof versioned>[0]["measures"];
  }>(
    cohort +
      `,
    totals AS (WITH ${counts}), outcome AS (WITH ${outcomes})
    SELECT (SELECT json_agg(t ORDER BY t.kind,t.label,t.key) FROM totals t) AS rows,
     (SELECT row_to_json(o) FROM outcome o) AS measures
    FROM workspaces WHERE id=$1 AND reporting`,
    args,
  );
  if (!data) return { enabled: false as const, rows: [] };
  return {
    enabled: true as const,
    ...versioned({ period: p, rows: data.rows, measures: data.measures }),
  };
}
const download = period.safeExtend({
  page: z.coerce.number().int().positive().default(1),
  revision: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
function selectPage(
  data: Awaited<ReturnType<typeof report>>,
  page: number,
  revision?: string,
) {
  if (!data.enabled) throw new Problem(403, "Reporting is off.");
  return pageOf(data, page, revision);
}
export function reportRoutes(app: FastifyInstance, db: Pool) {
  for (const path of ["/v1/agent/reports", "/v1/agent/reports/export"])
    app.get(path, async (req, res) =>
      tx(db, async (c) => {
        await c.query(
          "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",
        );
        const user = await actor(c, req, ["admin", "agent"]);
        if (user.role !== "admin" && user.staff_scope !== "lead")
          throw new Problem(403, "Supervisor access required.");
        const viewer = { member: user.id };
        if (!path.endsWith("/export"))
          return report(c, user.workspace_id, viewer, period.parse(req.query));
        const { page, revision, ...filters } = download.parse(req.query);
        const data = selectPage(
          await report(c, user.workspace_id, viewer, filters),
          page,
          revision,
        );
        res
          .type("text/csv; charset=utf-8")
          .header(
            "content-disposition",
            `attachment; filename="workload-${page}.csv"`,
          )
          .header("x-report-revision", data.revision)
          .header("x-report-pages", String(data.pages));
        return csv(data);
      }),
    );
  app.get(servicePath + "/reports", async (req) =>
    withClient(db, req, "reports", async ({ c, client }) => {
      const { page, revision, ...filters } = download.parse(req.query);
      return selectPage(
        await report(
          c,
          client.workspace_id,
          { group: client.group_id },
          filters,
        ),
        page,
        revision,
      );
    }),
  );
  app.post("/v1/admin/reporting", async (req) => {
    const input = z.strictObject({ enabled: z.boolean() }).parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "reports.configure",
      input,
      async ({ c, trace, user }) => {
        const w = user.workspace_id;
        await c.query("UPDATE workspaces SET reporting=$2 WHERE id=$1", [
          w,
          input.enabled,
        ]);
        await audit(
          c,
          trace,
          w,
          user.id,
          input.enabled ? "reports.enabled" : "reports.disabled",
          w,
        );
        return input;
      },
    );
  });
}
