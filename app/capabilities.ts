import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { actor } from "./identity.ts";
import { command } from "./commands.ts";
import { audit } from "./audit.ts";
import { Problem, missing } from "./http.ts";
import { forms } from "./forms.ts";

const skill = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_-]{0,39}$/);
const match = z.strictObject({ field: z.uuid(), key: skill });
export const specialist = z.strictObject({
  product: match,
  module: match.optional(),
  group: z.uuid(),
  skill,
});
export type Specialist = z.infer<typeof specialist>;
export const sampleAnswers = z.record(z.uuid(), skill);
const setting = z.strictObject({
  group: z.uuid(),
  version: z.number().int().nonnegative(),
  skills: z
    .array(skill)
    .max(20)
    .refine((v) => new Set(v).size === v.length),
});
export function capabilityRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/capabilities";
  app.get(path, async (req) => {
    const u = await actor(db, req, ["admin"]);
    const groups = (
      await db.query(
        `SELECT g.id,g.name,coalesce(r.version,0) AS version,coalesce(r.skills,'{}') AS skills FROM support_groups g
 LEFT JOIN LATERAL(SELECT version,skills FROM group_capabilities WHERE workspace_id=g.workspace_id AND group_id=g.id ORDER BY version DESC LIMIT 1) r ON true
 WHERE g.workspace_id=$1 AND g.active ORDER BY g.name`,
        [u.workspace_id],
      )
    ).rows;
    const config = await forms(db, u.workspace_id);
    const fields = config.fields.filter(
      (f) =>
        f.kind === "choice" &&
        f.visibility === "public" &&
        f.active &&
        config.types.some((t) => t.id === f.type_id && t.active),
    );
    return {
      groups,
      fields,
      types: config.types.map((t) => ({ id: t.id, name: t.name })),
    };
  });
  app.post(path, async (req) => {
    const change = setting.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "capabilities.save",
      change,
      async ({ c, user, trace }) => {
        const w = user.workspace_id,
          keys = [w, change.group];
        if (
          !(
            await c.query(
              "SELECT id FROM support_groups WHERE workspace_id=$1 AND id=$2 AND active FOR UPDATE",
              keys,
            )
          ).rowCount
        )
          missing();
        const {
          rows: [last],
        } = await c.query(
          "SELECT coalesce(max(version),0) AS version FROM group_capabilities WHERE workspace_id=$1 AND group_id=$2",
          keys,
        );
        if (change.version !== last.version)
          throw new Problem(409, "Team skills changed. Refresh and review.");
        const version = change.version + 1;
        await c.query(
          "INSERT INTO group_capabilities(workspace_id,group_id,version,skills,actor_id) VALUES($1,$2,$3,$4,$5)",
          [...keys, version, change.skills, user.id],
        );
        await audit(c, trace, w, user.id, "group.capabilities", change.group);
        return { version };
      },
    );
  });
}
export async function eligible(
  db: Pool | PoolClient,
  w: string,
  rule: Specialist,
  assignee: string | null,
  lock = false,
) {
  const config = await forms(db, w);
  const find = (
    input: z.infer<typeof match>,
    parent?: z.infer<typeof match>,
  ) => {
    const f = config.fields.find((f) => f.id === input.field);
    if (
      f?.kind !== "choice" ||
      !f.active ||
      f.visibility !== "public" ||
      f.parent_id !== parent?.field ||
      !config.types.some((t) => t.id === f.type_id && t.active)
    )
      return;
    const option = f.options.find(
      (o) => o.key === input.key && !o.retired && o.parent === parent?.key,
    );
    return option && f.label + " · " + option.label;
  };
  const product = find(rule.product),
    module = rule.module ? find(rule.module, rule.product) : null;
  if (!product || (rule.module && !module))
    return { fallback: "Choice unavailable" };
  const {
    rows: [group],
  } = await db.query(
    `SELECT g.name,(SELECT skills FROM group_capabilities WHERE workspace_id=$1 AND group_id=$2 ORDER BY version DESC LIMIT 1) AS skills
 FROM support_groups g WHERE g.workspace_id=$1 AND g.id=$2 AND g.active ${lock ? "FOR SHARE" : ""}`,
    [w, rule.group],
  );
  if (!group?.skills?.includes(rule.skill))
    return { fallback: "Group or skill unavailable" };
  const {
    rows: [member],
  } = await db.query(
    `SELECT m.id FROM group_members gm JOIN members m ON (m.workspace_id,m.id)=(gm.workspace_id,gm.member_id)
 WHERE gm.workspace_id=$1 AND gm.group_id=$2 AND ($3::uuid IS NULL OR m.id=$3)
 AND staff_can_read(m.workspace_id,m.id,gm.group_id,m.id)
 ORDER BY gm.lead DESC,m.id LIMIT 1 ${lock ? "FOR SHARE OF gm,m" : ""}`,
    [w, rule.group, assignee],
  );
  if (!member) return { fallback: "No eligible specialist" };
  return {
    assignee: member.id as string,
    group: rule.group,
    team: group.name as string,
    skill: rule.skill,
    product,
    module,
  };
}
