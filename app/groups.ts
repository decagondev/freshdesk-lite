import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { rosterLock } from "./assignment.ts";
import { setProperties, type Ticket } from "./lifecycle.ts";
import { actor } from "./identity.ts";
import { command, type Command } from "./commands.ts";
import { audit } from "./audit.ts";
import { Problem } from "./http.ts";

const name = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\0\r\n]+$/);
const roster = z.array(
  z.strictObject({ id: z.uuid().toLowerCase(), lead: z.boolean() }),
);
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), name, roster }),
  z.strictObject({
    action: z.literal("update"),
    name,
    roster,
    id: z.uuid(),
    version: z.number().int().positive(),
    active: z.boolean(),
  }),
]);
const members = `COALESCE((SELECT jsonb_agg(jsonb_build_object('id',gm.member_id,'lead',gm.lead) ORDER BY gm.member_id)
 FROM group_members gm WHERE gm.workspace_id=g.workspace_id AND gm.group_id=g.id),'[]'::jsonb)`;
async function record({ c, user, trace }: Command, id: string, event: string) {
  await c.query(
    `INSERT INTO group_revisions(workspace_id,group_id,version,name,active,roster,actor_id)
 SELECT workspace_id,id,version,name,active,${members},$3 FROM support_groups g WHERE workspace_id=$1 AND id=$2`,
    [user.workspace_id, id, user.id],
  );
  await audit(c, trace, user.workspace_id, user.id, event, id);
}

// Deactivation removes even dormant memberships so reinviting cannot restore privileges.
export async function leaveGroups(ctx: Command, member: string) {
  const {
    c,
    user: { workspace_id: w },
  } = ctx;
  const { rows } = await c.query(
    `SELECT g.id FROM support_groups g JOIN group_members m ON (g.workspace_id,g.id)=(m.workspace_id,m.group_id)
 WHERE g.workspace_id=$1 AND m.member_id=$2 ORDER BY g.id FOR UPDATE OF g`,
    [w, member],
  );
  for (const { id } of rows) {
    const removed = await c.query(
      "DELETE FROM group_members WHERE workspace_id=$1 AND group_id=$2 AND member_id=$3",
      [w, id, member],
    );
    if (!removed.rowCount) continue;
    await c.query(
      "UPDATE support_groups SET version=version+1 WHERE workspace_id=$1 AND id=$2",
      [w, id],
    );
    await record(ctx, id, "group.member_removed");
  }
}
export async function releaseMember(ctx: Command, member: string) {
  const { rows } = await ctx.c.query<Ticket>(
    "SELECT * FROM tickets WHERE workspace_id=$1 AND assignee_id=$2 AND status<>'closed' ORDER BY id FOR UPDATE",
    [ctx.user.workspace_id, member],
  );
  for (const ticket of rows)
    await setProperties(ctx, ticket, { assignee_id: null });
}
type Input = z.infer<typeof schema>;
async function save(ctx: Command, input: Input) {
  const { c, user } = ctx;
  const w = user.workspace_id;
  const admin = user.role === "admin";
  if (!admin && input.action === "create")
    throw new Problem(403, "Administrator required.");
  await rosterLock(c, w, true);
  const ids = input.roster.map((m) => m.id);
  // Lock staff before the group, in the same order used by deactivation.
  const eligible = await c.query(
    `SELECT id FROM members WHERE workspace_id=$1 AND id=ANY($2::uuid[]) AND active AND role IN ('agent','admin') ORDER BY id FOR SHARE`,
    [w, ids],
  );
  if (eligible.rowCount !== ids.length)
    throw new Problem(422, "Select each active staff member only once.");
  let group;
  if (input.action === "create") {
    group = (
      await c.query(
        "INSERT INTO support_groups(workspace_id,name) VALUES($1,$2) RETURNING id,version",
        [w, input.name],
      )
    ).rows[0];
  } else {
    const keys = [w, input.id];
    const current = (
      await c.query(
        "SELECT name,version,active FROM support_groups WHERE workspace_id=$1 AND id=$2 FOR UPDATE",
        keys,
      )
    ).rows[0];
    if (!current || current.version !== input.version)
      throw new Problem(409, "Group changed. Reload before saving.");
    if (!admin) {
      const leads = (
        await c.query(
          "SELECT member_id FROM group_members WHERE workspace_id=$1 AND group_id=$2 AND lead",
          keys,
        )
      ).rows.map((m) => m.member_id);
      const proposed = input.roster.filter((m) => m.lead).map((m) => m.id);
      if (
        !current.active ||
        !input.active ||
        input.name !== current.name ||
        !leads.includes(user.id) ||
        leads.length !== proposed.length ||
        !leads.every((id) => proposed.includes(id))
      )
        throw new Problem(
          403,
          "Only an administrator can change group details or leads.",
        );
    }
    // Release work against the old label before changing the roster.
    const affected = await c.query<Ticket>(
      `SELECT * FROM tickets WHERE workspace_id=$1 AND group_id=$2 AND status<>'closed'
       AND (NOT $3::boolean OR (assignee_id IS NOT NULL AND NOT assignee_id=ANY($4::uuid[]))) ORDER BY id FOR UPDATE`,
      [...keys, input.active, ids],
    );
    for (const ticket of affected.rows)
      await setProperties(
        ctx,
        ticket,
        input.active
          ? { assignee_id: null }
          : { assignee_id: null, group_id: null },
      );
    group = (
      await c.query(
        "UPDATE support_groups SET name=$3,active=$4,version=version+1 WHERE workspace_id=$1 AND id=$2 RETURNING id,version",
        [...keys, input.name, input.active],
      )
    ).rows[0];
    await c.query(
      "DELETE FROM group_members WHERE workspace_id=$1 AND group_id=$2",
      keys,
    );
  }
  await c.query(
    `INSERT INTO group_members(workspace_id,group_id,member_id,lead)
 SELECT $1,$2,id,lead FROM jsonb_to_recordset($3::jsonb) AS r(id uuid,lead boolean)`,
    [w, group.id, JSON.stringify(input.roster)],
  );
  await record(
    ctx,
    group.id,
    input.action === "create" ? "group.created" : "group.updated",
  );
  return group;
}
export function groups(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/groups";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    const admin = user.role === "admin";
    const { rows } = await db.query(
      `SELECT g.id,g.name,g.active,g.version,${members} AS roster,
 (SELECT json_agg(json_build_object('name',r.name,'version',r.version,'active',r.active,'at',r.created_at) ORDER BY version DESC)
 FROM group_revisions r WHERE r.workspace_id=g.workspace_id AND r.group_id=g.id) history
 FROM support_groups g WHERE workspace_id=$1 AND ($2 OR (g.active AND EXISTS(
 SELECT 1 FROM group_members gm WHERE gm.workspace_id=g.workspace_id AND gm.group_id=g.id AND gm.member_id=$3 AND gm.lead)))
 ORDER BY active DESC, lower(name),id`,
      [user.workspace_id, admin, user.id],
    );
    const staff =
      admin || rows.length
        ? (
            await db.query(
              "SELECT id,name FROM members WHERE workspace_id=$1 AND active AND role IN ('agent','admin') ORDER BY name,id",
              [user.workspace_id],
            )
          ).rows
        : [];
    return { groups: rows, staff };
  });
  app.post(path, async (req) => {
    const input = schema.parse(req.body);
    return command(
      db,
      req,
      ["admin", "agent"],
      "group.write",
      input,
      async (ctx) => {
        try {
          return await save(ctx, input);
        } catch (error) {
          if ((error as { code?: string }).code === "23505")
            throw new Problem(409, "Group name already in use.");
          throw error;
        }
      },
    );
  });
}
