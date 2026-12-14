import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { missing, Problem } from "../http.ts";
import { eligible, messageFiles } from "../files/access.ts";
import { objects, type ObjectStore, type Stored } from "../files/storage.ts";
import { checkedBytes } from "../files/objects.ts";
import { servicePath, withClient } from "./clients.ts";

const page = z.strictObject({
  limit: z.coerce.number().int().min(1).max(50).default(25),
  after: z.uuid().optional(),
});
const sequence = page.extend({
  after: z
    .string()
    .regex(/^(0|[1-9][0-9]{0,17})$/)
    .default("0"),
});
const resources = {
  tickets: `SELECT id,number,subject,priority,status,source,version,created_at,updated_at,group_id,assignee_id,type_id
 FROM tickets WHERE workspace_id=$1 AND ($2::uuid IS NULL OR group_id=$2)`,
  contacts:
    "SELECT id,name,company_id,version FROM contacts WHERE workspace_id=$1 AND $2::uuid IS NULL",
  companies:
    "SELECT id,name,version FROM companies WHERE workspace_id=$1 AND $2::uuid IS NULL",
  users:
    "SELECT id,name,role FROM members WHERE workspace_id=$1 AND active AND $2::uuid IS NULL",
  groups:
    "SELECT id,name,version FROM support_groups WHERE workspace_id=$1 AND active AND ($2::uuid IS NULL OR id=$2)",
  fields: `SELECT id,type_id,definition-'options'-'filterable'-'requiredFor' || CASE WHEN definition ? 'options' THEN jsonb_build_object('options',ARRAY(SELECT opt FROM jsonb_array_elements(definition->'options') opt WHERE opt->>'retired' IS DISTINCT FROM 'true')) ELSE '{}'::jsonb END AS definition FROM ticket_fields f WHERE workspace_id=$1 AND definition->>'active'='true' AND definition->>'visibility'='public' AND $2::uuid IS NULL AND EXISTS(SELECT 1 FROM ticket_types t WHERE t.workspace_id=f.workspace_id AND t.id=f.type_id AND t.active)`,
  articles:
    "SELECT id,revision,title,category,folder,body FROM published_articles WHERE workspace_id=$1 AND $2::uuid IS NULL",
};
function bounded(rows: Record<string, unknown>[], limit: number, key = "id") {
  return {
    items: rows.slice(0, limit),
    next: rows.length > limit ? String(rows[limit - 1][key]) : null,
  };
}
async function positionChanges(c: PoolClient, w: string) {
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,53))", [w]);
  // New statement after the lock: a concurrent reader may have committed while this one waited.
  return (
    await c.query(
      `WITH batch AS (
 SELECT event_id,row_number() OVER (ORDER BY event_id) AS n FROM service_changes
 WHERE workspace_id=$1 AND position IS NULL ORDER BY event_id LIMIT 1000),
 head AS (SELECT coalesce(max(position),0) AS last FROM service_changes WHERE workspace_id=$1)
 UPDATE service_changes e SET position=head.last+batch.n FROM batch,head WHERE e.event_id=batch.event_id`,
      [w],
    )
  ).rowCount;
}
export async function feedPage(
  c: PoolClient,
  w: string,
  group: string | null,
  after: string,
  limit: number,
  kind: string | null = null,
) {
  const assigned = await positionChanges(c, w);
  const { rows } = await c.query(
    `SELECT position AS cursor,event_id AS change_id,kind,resource_id AS id,recorded_at,
 CASE WHEN removed OR ($2::uuid IS NOT NULL AND kind IN ('tickets','groups') AND current_group IS DISTINCT FROM $2) THEN 'remove' ELSE 'refresh' END AS action
 FROM service_changes WHERE workspace_id=$1 AND position>$3::bigint AND ($5::text IS NULL OR kind=$5)
 AND ($2::uuid IS NULL OR kind IN ('fields','articles') OR previous_group=$2 OR current_group=$2)
 ORDER BY position LIMIT $4`,
    [w, group, after, limit + 1, kind],
  );
  const items = rows.slice(0, limit);
  return {
    items,
    after: items.at(-1)?.cursor ?? after,
    more: rows.length > limit || assigned === 1000,
  };
}
export function readRoutes(
  app: FastifyInstance,
  db: Pool,
  store: ObjectStore = objects,
) {
  for (const [name, sql] of Object.entries(resources)) {
    const path = servicePath + "/" + name;
    const directory = ["contacts", "companies", "users"].includes(name);
    // Shared public guidance and field definitions are workspace-wide even for team clients.
    const scoped = ["groups", "tickets"].includes(name);
    for (const detail of [false, true]) {
      app.get(path + (detail ? "/:id" : ""), async (req) =>
        withClient(db, req, "read", async ({ c, client }) => {
          if (directory && client.group_id)
            throw new Problem(403, "Workspace directory access required.");
          const args = [client.workspace_id, scoped ? client.group_id : null];
          if (detail) {
            const { id } = z.object({ id: z.uuid() }).parse(req.params);
            const {
              rows: [record],
            } = await c.query(sql + " AND id=$3", [...args, id]);
            return record ?? missing();
          }
          const { after, limit } = page.parse(req.query);
          const { rows } = await c.query(
            sql + " AND ($3::uuid IS NULL OR id>$3) ORDER BY id LIMIT $4",
            [...args, after ?? null, limit + 1],
          );
          return bounded(rows, limit);
        }),
      );
    }
  }
  app.get(servicePath + "/changes", async (req) =>
    withClient(db, req, "read", async (ctx) => {
      const { after, limit } = sequence.parse(req.query);
      return feedPage(
        ctx.c,
        ctx.client.workspace_id,
        ctx.client.group_id,
        after,
        limit,
      );
    }),
  );
  app.get(servicePath + "/tickets/:id/conversations", async (req) =>
    withClient(db, req, "read", async ({ client, c }) => {
      const { id } = z.object({ id: z.uuid() }).parse(req.params);
      const { after, limit } = sequence.parse(req.query);
      if (
        !(
          await c.query(
            "SELECT 1 FROM tickets WHERE workspace_id=$1 AND id=$2 AND ($3::uuid IS NULL OR group_id=$3) FOR SHARE",
            [client.workspace_id, id, client.group_id],
          )
        ).rowCount
      )
        missing();
      const { rows } = await c.query(
        `SELECT m.id,m.seq,m.body,m.created_at,${messageFiles} AS documents FROM messages m
    WHERE m.workspace_id=$1 AND m.ticket_id=$2 AND m.visibility='public' AND m.seq>$3::bigint ORDER BY m.seq LIMIT $4`,
        [client.workspace_id, id, after, limit + 1],
      );
      return bounded(rows, limit, "seq");
    }),
  );
  app.get(servicePath + "/files/:id", async (req, res) => {
    const bytes = await withClient(db, req, "read", async ({ c, client }) => {
      const { id } = z.object({ id: z.uuid() }).parse(req.params);
      const {
        rows: [file],
      } = await c.query<Stored>(
        `SELECT f.* FROM private_objects f JOIN messages m ON (f.workspace_id,f.message_id)=(m.workspace_id,m.id)
    JOIN tickets t ON (m.workspace_id,m.ticket_id)=(t.workspace_id,t.id) JOIN workspaces org ON t.workspace_id=org.id
    WHERE f.workspace_id=$1 AND f.id=$2 AND ($3::uuid IS NULL OR t.group_id=$3) AND m.visibility='public'
    AND ${eligible} FOR SHARE OF t,m,f,org`,
        [client.workspace_id, id, client.group_id],
      );
      if (!file) missing();
      return checkedBytes(file, store);
    });
    return res
      .type("application/octet-stream")
      .header("content-disposition", "attachment")
      .send(bytes);
  });
}
