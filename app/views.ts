import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import type { Actor } from "./identity.ts";
import { command } from "./commands.ts";
import { audit } from "./audit.ts";
import { missing, Problem } from "./http.ts";
import { validValue, type Field } from "./fields.ts";
import { priority, status } from "./lifecycle.ts";

const id = z.uuid().toLowerCase();
export const filters = z.strictObject({
  queue: z.enum(["mine", "unassigned", "all"]).default("all"),
  group: z.union([id, z.enum(["mine", "none"])]).optional(),
  q: z
    .string()
    .trim()
    .max(160)
    .regex(/^[^\x00\r\n]*$/)
    .default(""),
  priority: priority.optional(),
  deadline: z
    .enum(["due", "overdue", "paused", "later", "unavailable"])
    .optional(),
  status: z.union([status, id]).optional(),
  type: id.optional(),
  tag: id.optional(),
  field: id.optional(),
  answer: z.string().min(1).max(80).optional(),
});
type Filters = z.infer<typeof filters>;
type Option = { id: string; name: string; joined?: boolean };
type View = {
  id: string;
  name: string;
  filters: Filters;
  requires_membership: boolean;
};
type Catalog = {
  clocks: boolean;
  answerFields: (Field & { form: string })[];
  groups: Option[];
  types: Option[];
  tags: Option[];
  statuses: Option[];
  views: View[];
};
async function directory(c: PoolClient, user: Actor) {
  const {
    rows: [result],
  } = await c.query<Catalog>(
    `SELECT
 coalesce((SELECT enabled FROM service_policies WHERE workspace_id=$1 ORDER BY revision DESC LIMIT 1),false)
 AND coalesce((SELECT enabled FROM service_calendars WHERE workspace_id=$1 ORDER BY revision DESC LIMIT 1),false) AS clocks,
 ARRAY(SELECT f.definition||jsonb_build_object('id',f.id,'type_id',k.id,'form',k.name)
 FROM ticket_fields f JOIN ticket_types k ON k.workspace_id=f.workspace_id AND k.id=f.type_id
 WHERE f.workspace_id=$1 AND k.active AND f.definition @> '{"active":true,"filterable":true}'
 AND f.definition->>'visibility' IN ('staff','public') AND f.definition->>'kind'<>'text'
 ORDER BY k.position,lower(k.name),(f.definition->>'position')::int,f.id) AS "answerFields",
 ARRAY(SELECT json_build_object('id',g.id,'name',g.name,'joined',EXISTS(SELECT 1 FROM group_members gm WHERE gm.workspace_id=g.workspace_id AND gm.group_id=g.id AND gm.member_id=$2))
 FROM support_groups g WHERE workspace_id=$1 AND active ORDER BY lower(name)) groups,
 ARRAY(SELECT json_build_object('id',id,'name',name) FROM ticket_types WHERE workspace_id=$1 AND active ORDER BY position,lower(name)) types,
 ARRAY(SELECT json_build_object('id',id,'name',label) FROM workspace_tags wt WHERE workspace_id=$1 AND ($3::boolean OR EXISTS(SELECT 1 FROM ticket_tags tt JOIN tickets t ON (t.workspace_id,t.id)=(tt.workspace_id,tt.ticket_id) WHERE tt.workspace_id=wt.workspace_id AND tt.tag_id=wt.id AND staff_can_read(t.workspace_id,$2,t.group_id,t.assignee_id))) ORDER BY normalized) tags,
 ARRAY(SELECT json_build_object('id',id,'name',label) FROM desk_statuses WHERE workspace_id=$1 AND active ORDER BY lower(label)) statuses,
 ARRAY(SELECT json_build_object('id',id,'name',name,'filters',filters,'requires_membership',requires_membership) FROM inbox_views WHERE workspace_id=$1 AND member_id=$2 ORDER BY lower(name)) views`,
    [user.workspace_id, user.id, user.staff_scope === "workspace"],
  );
  for (const f of result.answerFields)
    if (f.kind === "choice") f.options = f.options.filter((o) => !o.retired);
  return result;
}
function typed(catalog: Catalog, filter: Filters) {
  const f = catalog.answerFields.find((x) => x.id === filter.field);
  const raw = filter.answer;
  if (!f || !raw || (filter.type && filter.type !== f.type_id)) return null;
  const value =
    f.kind === "checkbox"
      ? raw === "true"
        ? true
        : raw === "false"
          ? false
          : null
      : f.kind === "number"
        ? /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)
          ? Number(raw)
          : null
        : raw;
  return validValue(f, value) ? { type: f.type_id, value } : null;
}
function issue(catalog: Catalog, filter: Filters, guard = false) {
  if (filter.deadline && !catalog.clocks) return "Service deadlines are off.";
  if (filter.group && id.safeParse(filter.group).success) {
    const team = catalog.groups.find((g) => g.id === filter.group);
    if (!team) return "Group retired or unavailable.";
    if (guard && !team.joined)
      return "You are no longer a member of this group.";
  }
  if (
    filter.status &&
    !status.safeParse(filter.status).success &&
    !catalog.statuses.some((s) => s.id === filter.status)
  )
    return "Status retired or unavailable.";
  if (filter.type && !catalog.types.some((t) => t.id === filter.type))
    return "Type retired or unavailable.";
  if (filter.tag && !catalog.tags.some((t) => t.id === filter.tag))
    return "Tag unavailable.";
  if ((filter.field || filter.answer) && !typed(catalog, filter))
    return "Answer filter unavailable. Select an active field and matching value.";
  return null;
}
export async function resolveView(
  c: PoolClient,
  user: Actor,
  params: Record<string, unknown>,
) {
  const { views, ...choices } = await directory(c, user);
  const catalog = { views, ...choices };
  const view =
    params.view === undefined
      ? undefined
      : (views.find((x) => x.id === params.view) ?? missing());
  const query = filters.parse(
    view
      ? { ...view.filters, ...(params.queue ? { queue: params.queue } : {}) }
      : params,
  );
  const warning = issue(catalog, query, view?.requires_membership);
  const answer = typed(catalog, query);
  const { field: omitted, answer: removed, ...safe } = query;
  return {
    query,
    answer,
    warning,
    choices,
    selected: view
      ? {
          name: view.name,
          id: view.id,
          filters:
            query.field && !answer ? { ...safe, field: "unavailable" } : query,
        }
      : null,
    views: views.map((v) => ({
      id: v.id,
      name: v.name,
      warning: issue(catalog, v.filters, v.requires_membership),
    })),
  };
}
const write = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("save"),
    name: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^\0\r\n]+$/),
    filters,
  }),
  z.strictObject({ action: z.literal("delete"), id }),
]);
export function viewRoutes(app: FastifyInstance, db: Pool) {
  app.post("/v1/agent/views", async (req) => {
    const input = write.parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "view.write",
      input,
      async ({ c, user, trace }) => {
        const keys = [user.workspace_id, user.id];
        if (input.action === "delete") {
          const result = await c.query(
            "DELETE FROM inbox_views WHERE workspace_id=$1 AND member_id=$2 AND id=$3",
            [...keys, input.id],
          );
          if (!result.rowCount) missing();
          await audit(c, trace, keys[0], keys[1], "view.deleted", input.id);
          return { id: input.id };
        }
        const catalog = await directory(c, user);
        const warning = issue(catalog, input.filters);
        if (warning) throw new Problem(422, warning);
        const guard = catalog.groups.some(
          (g) => g.id === input.filters.group && g.joined,
        );
        const {
          rows: [row],
        } = await c.query(
          `INSERT INTO inbox_views(workspace_id,member_id,name,filters,requires_membership)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
          [...keys, input.name, input.filters, guard],
        );
        if (!row) throw new Problem(409, "Choose another view name.");
        await audit(c, trace, keys[0], keys[1], "view.saved", row.id);
        return row;
      },
    );
  });
}
