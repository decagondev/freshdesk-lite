import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { command } from "./commands.ts";
import { actor } from "./identity.ts";
import { Problem } from "./http.ts";
import { audit } from "./audit.ts";

export const status = z.enum(["open", "pending", "resolved", "closed"]);
const label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\0\r\n]+$/)
  .refine((s) => !status.safeParse(s.toLowerCase()).success);
const publication = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), state: status, label }),
  z.strictObject({
    action: z.literal("update"),
    id: z.uuid(),
    version: z.number().int().positive(),
    label,
    active: z.boolean(),
  }),
]);

export async function resolveStatus(c: PoolClient, w: string, value: string) {
  const base = status.safeParse(value);
  if (base.success)
    return {
      status: base.data,
      status_id: null,
      status_label: null,
      status_version: null,
    };
  const {
    rows: [mapped],
  } = await c.query<{
    status: z.infer<typeof status>;
    status_id: string;
    status_label: string;
    status_version: number;
  }>(
    "SELECT state AS status,id AS status_id,label AS status_label,version AS status_version FROM desk_statuses WHERE workspace_id=$1 AND id=$2 AND active FOR SHARE",
    [w, value],
  );
  if (!mapped)
    throw new Problem(422, "Choose an active status in this workspace.");
  return mapped;
}
export function statuses(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/statuses";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]);
    return (
      await db.query(
        "SELECT id,label,state,active,version FROM desk_statuses WHERE workspace_id=$1 ORDER BY active DESC,lower(label)",
        [user.workspace_id],
      )
    ).rows;
  });
  app.post(path, async (req) => {
    const input = publication.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "status.publish",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        try {
          const {
            rows: [row],
          } =
            input.action === "create"
              ? await c.query(
                  "INSERT INTO desk_statuses(workspace_id,label,state) VALUES($1,$2,$3) RETURNING id,version",
                  [w, input.label, input.state],
                )
              : await c.query(
                  "UPDATE desk_statuses SET label=$4,active=$5,version=version+1 WHERE workspace_id=$1 AND id=$2 AND version=$3 RETURNING id,version",
                  [w, input.id, input.version, input.label, input.active],
                );
          if (!row)
            throw new Problem(
              409,
              "Status changed. Refresh before publishing.",
            );
          await c.query(
            `INSERT INTO status_revisions(workspace_id,status_id,version,label,active,actor_id)
 SELECT workspace_id,id,version,label,active,$3 FROM desk_statuses WHERE workspace_id=$1 AND id=$2`,
            [w, row.id, user.id],
          );
          await audit(c, trace, w, user.id, "status.published", row.id);
          return row;
        } catch (error) {
          if ((error as { code?: string }).code === "23505")
            throw new Problem(409, "Status label already in use.");
          throw error;
        }
      },
    );
  });
}
