import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";
import { tx } from "../database.ts";
import { command } from "../commands.ts";
import { actor } from "../identity.ts";
import { Problem, missing } from "../http.ts";
import { audit } from "../audit.ts";

const scope = z.enum(["read", "note", "reply", "reports"]);
type Scope = z.infer<typeof scope>;
const days = z.number().int().min(1).max(90);
const target = { id: z.uuid(), version: z.number().int().positive() };
const update = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("issue"),
    label: z.string().trim().min(1).max(64),
    scopes: z
      .array(scope)
      .min(1)
      .max(4)
      .refine((v) => new Set(v).size === v.length),
    days,
    group_id: z.uuid().nullable(),
  }),
  z.strictObject({ action: z.literal("rotate"), ...target, days }),
  z.strictObject({ action: z.literal("revoke"), ...target }),
]);
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export type Client = {
  workspace_id: string;
  id: string;
  version: number;
  group_id: string | null;
  scopes: Scope[];
};
export type ClientContext = { c: PoolClient; client: Client; trace: string };
export const servicePath = "/v1/service/:workspace";
export async function withClient<T>(
  db: Pool,
  req: FastifyRequest,
  permission: Scope,
  work: (ctx: ClientContext) => Promise<T>,
) {
  const { workspace } = z
    .object({ workspace: z.string().min(1).max(64) })
    .parse(req.params);
  const token = /^Bearer (desk_local_[a-zA-Z0-9_-]{43})$/.exec(
    req.headers.authorization ?? "",
  )?.[1];
  if (!token) throw new Problem(401, "Service identity required.");
  return tx(db, async (c) => {
    const {
      rows: [client],
    } = await c.query<Client>(
      `SELECT i.id,i.workspace_id,i.group_id,i.scopes,i.version
 FROM integration_clients i JOIN workspaces w ON i.workspace_id=w.id WHERE i.digest=$1 AND w.slug=$2 AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp()
 AND (i.group_id IS NULL OR EXISTS(SELECT 1 FROM support_groups g WHERE g.workspace_id=w.id AND g.id=i.group_id AND g.active))
 FOR UPDATE OF i`,
      [hash(token), workspace],
    );
    if (!client) throw new Problem(401, "Service identity unavailable.");
    if (
      client.group_id &&
      !(
        await c.query(
          "SELECT 1 FROM support_groups WHERE workspace_id=$1 AND id=$2 AND active FOR SHARE",
          [client.workspace_id, client.group_id],
        )
      ).rowCount
    )
      throw new Problem(401, "Service identity unavailable.");
    if (!client.scopes.includes(permission))
      throw new Problem(403, "Service permission required.");
    const active = await c.query(
      "UPDATE integration_clients SET uses=uses+1,last_used_at=clock_timestamp() WHERE workspace_id=$1 AND id=$2 AND expires_at>clock_timestamp()",
      [client.workspace_id, client.id],
    );
    if (!active.rowCount)
      throw new Problem(401, "Service identity unavailable.");
    return work({ c, client, trace: req.id });
  });
}

export function clientRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/clients";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]);
    const w = user.workspace_id;
    const { rows } = await db.query(
      `SELECT i.id,i.label,i.group_id,g.name AS team,i.scopes,i.version,i.issued_at,i.expires_at,i.last_used_at,i.uses,
   CASE WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.expires_at<=now() THEN 'expired'
   WHEN i.group_id IS NOT NULL AND NOT g.active THEN 'inactive group' ELSE 'active' END AS state
   FROM integration_clients i LEFT JOIN support_groups g ON g.workspace_id=i.workspace_id AND g.id=i.group_id
   WHERE i.workspace_id=$1 ORDER BY i.created_at DESC,i.id`,
      [w],
    );
    return {
      clients: rows,
      groups: (
        await db.query(
          "SELECT id,name FROM support_groups WHERE workspace_id=$1 AND active ORDER BY name,id",
          [w],
        )
      ).rows,
    };
  });
  app.post(path, async (req) => {
    const input = update.parse(req.body);
    // Keep the first response separate from the replayable, non-secret database receipt.
    let issued: string | undefined;
    const receipt = await command(
      db,
      req,
      ["admin"],
      "service.manage",
      input,
      async ({ user, c, trace }) => {
        const w = user.workspace_id;
        if (input.action === "issue" && input.group_id) {
          if (
            !(
              await c.query(
                "SELECT 1 FROM support_groups WHERE workspace_id=$1 AND id=$2 AND active FOR SHARE",
                [w, input.group_id],
              )
            ).rowCount
          )
            missing();
        }
        if (input.action !== "revoke")
          issued = "desk_local_" + randomBytes(32).toString("base64url");
        const {
          rows: [item],
        } =
          input.action === "issue"
            ? await c.query(
                `INSERT INTO integration_clients(workspace_id,label,group_id,scopes,digest,expires_at)
       VALUES($1,$2,$3,$4,$5,now()+$6::int*interval '1 day') RETURNING id,version`,
                [
                  w,
                  input.label,
                  input.group_id,
                  input.scopes,
                  hash(issued!),
                  input.days,
                ],
              )
            : await c.query(
                `UPDATE integration_clients SET version=version+1,digest=$4,
      issued_at=CASE WHEN $4::text IS NULL THEN issued_at ELSE now() END,
      expires_at=CASE WHEN $4::text IS NULL THEN expires_at ELSE now()+$5::int*interval '1 day' END,
      revoked_at=CASE WHEN $4::text IS NULL THEN now() END
      WHERE workspace_id=$1 AND id=$2 AND version=$3 AND revoked_at IS NULL RETURNING id,version`,
                [
                  w,
                  input.id,
                  input.version,
                  issued ? hash(issued) : null,
                  input.action === "rotate" ? input.days : null,
                ],
              );
        if (!item)
          throw new Problem(
            409,
            "Client unavailable or changed. Refresh the list.",
          );
        if (input.action === "revoke")
          await c.query(
            "UPDATE change_subscriptions SET state='removed',version=version+1 WHERE workspace_id=$1 AND client_id=$2 AND state<>'removed'",
            [w, item.id],
          );
        await audit(c, trace, w, user.id, "service." + input.action, item.id);
        return { id: item.id, version: item.version };
      },
    );
    return { ...receipt, ...(issued ? { credential: issued } : {}) };
  });
  app.get(servicePath + "/access/:scope", async (req) => {
    const { scope: permission } = z.object({ scope }).parse(req.params);
    return withClient(db, req, permission, async ({ client }) => ({
      id: client.id,
      group_id: client.group_id,
      permission,
    }));
  });
}
