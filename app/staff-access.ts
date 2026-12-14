import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { command } from "./commands.ts";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { rosterLock } from "./assignment.ts";
import { Problem } from "./http.ts";
const policy = z
  .strictObject({
    id: z.uuid(),
    version: z.number().int().positive(),
    scope: z.enum(["workspace", "restricted", "lead"]),
    unassigned: z.boolean(),
    outside: z.boolean(),
  })
  .refine((p) => p.scope !== "workspace" || (!p.unassigned && !p.outside));
export function staffAccess(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/staff-access";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]);
    return (
      await db.query(
        `SELECT id,name,staff_scope AS scope,allow_unassigned AS unassigned,allow_outside AS outside,access_version AS version
 FROM members WHERE workspace_id=$1 AND role='agent' AND active ORDER BY name,id`,
        [user.workspace_id],
      )
    ).rows;
  });
  app.post(path, async (req) => {
    const body = policy.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "staff.access",
      body,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        await rosterLock(c, w, true);
        const {
          rows: [saved],
        } = await c.query(
          `UPDATE members SET staff_scope=$4,allow_unassigned=$5,allow_outside=$6,access_version=access_version+1
 WHERE workspace_id=$1 AND id=$2 AND access_version=$3 AND active AND role='agent' RETURNING id,access_version AS version`,
          [w, body.id, body.version, body.scope, body.unassigned, body.outside],
        );
        if (!saved)
          throw new Problem(
            409,
            "Staff access changed or unavailable. Refresh before saving.",
          );
        await c.query(
          "INSERT INTO staff_access_changes(workspace_id,member_id,version,actor_id,policy) VALUES($1,$2,$3,$4,$5)",
          [w, body.id, saved.version, user.id, body],
        );
        await audit(c, trace, w, user.id, "staff.access_changed", body.id);
        return saved;
      },
    );
  });
}
