import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { tx } from "../database.ts";
import { actor } from "../identity.ts";
import { audit } from "../audit.ts";
import { rosterLock } from "../assignment.ts";
import type { Command } from "../commands.ts";
import { missing, Problem } from "../http.ts";
import { checkedBytes } from "./objects.ts";
import { objects, type Stored, type ObjectStore } from "./storage.ts";
import { enabled, policy } from "./screening.ts";

export const documentIds = z
  .array(z.uuid().toLowerCase())
  .min(1)
  .max(3)
  .refine((ids) => new Set(ids).size === ids.length);
export async function available(
  { c, user }: Command,
  ids: string[],
  store: ObjectStore = objects,
) {
  const w = user.workspace_id;
  const p = await policy(c, w, true);
  const { rows } = await c.query<Stored>(
    `SELECT * FROM private_objects
 WHERE workspace_id=$1 AND owner_id=$2 AND id=ANY($3::uuid[]) AND message_id IS NULL
 AND expires_at>clock_timestamp() AND completed_at IS NOT NULL AND screening='clean'
 ORDER BY id FOR UPDATE`,
    [w, user.id, ids],
  );
  if (rows.length !== ids.length || rows.some((row) => !enabled(p, row)))
    throw new Problem(
      422,
      "Re-select available documents and check the current upload policy.",
    );
  for (const row of rows) await checkedBytes(row, store);
  return rows;
}
export async function linkDocuments(
  ctx: Command,
  ids: string[],
  ticket: string,
  message: string | undefined,
  store?: ObjectStore,
) {
  const { c, user, trace } = ctx;
  const w = user.workspace_id;
  const {
    rows: [m],
  } = await c.query(
    `SELECT m.id FROM tickets t JOIN messages m ON (m.workspace_id,m.ticket_id)=(t.workspace_id,t.id)
 WHERE t.workspace_id=$1 AND t.id=$2 AND m.author_id=$3 AND (m.visibility='private' OR t.source='portal')
 AND CASE WHEN $4::uuid IS NULL THEN m.seq=1 ELSE m.id=$4 END`,
    [w, ticket, user.id, message ?? null],
  );
  if (!m) throw new Problem(422, "Use a portal message or a private note.");
  const rows = await available(ctx, ids, store);
  await attach(ctx, rows, m.id);
}
export async function attach(
  { c, user, trace }: Command,
  rows: { id: string }[],
  message: string,
) {
  const w = user.workspace_id;
  for (const row of rows) {
    const result = await c.query(
      "UPDATE private_objects SET message_id=$3 WHERE workspace_id=$1 AND id=$2 AND message_id IS NULL AND expires_at>clock_timestamp()",
      [w, row.id, message],
    );
    if (!result.rowCount)
      throw new Problem(422, "Upload expired. Select the file again.");
    await audit(c, trace, w, user.id, "files.attached", row.id);
  }
}

export const eligible = `f.screening='clean' AND f.completed_at IS NOT NULL AND org.document_mode='simulated'
 AND f.mime=ANY(org.document_types) AND f.bytes<=org.document_limit`;
export const messageFiles = `(SELECT json_agg(json_build_object('id',f.id,'name',f.name,'bytes',f.bytes,'mime',f.mime) ORDER BY f.created_at,f.id)
 FROM private_objects f JOIN workspaces org ON org.id=f.workspace_id WHERE (f.workspace_id,f.message_id)=(m.workspace_id,m.id) AND ${eligible})`;
const visible = `FROM private_objects f JOIN workspaces org ON org.id=f.workspace_id
 JOIN messages m ON (m.workspace_id,m.id)=(f.workspace_id,f.message_id)
 JOIN tickets t ON (t.workspace_id,t.id)=(m.workspace_id,m.ticket_id)
 JOIN members u ON u.workspace_id=t.workspace_id AND u.id=$2 AND u.active
 WHERE f.workspace_id=$1 AND ${eligible} AND
 (staff_can_read(t.workspace_id,u.id,t.group_id,t.assignee_id) OR (u.role='requester' AND t.requester_id=u.id AND m.visibility='public'))`;

export function grants(
  app: FastifyInstance,
  db: Pool,
  store: ObjectStore = objects,
) {
  app.post("/v1/documents/:id/grant", async (req) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    return tx(db, async (c) => {
      const u = await actor(c, req);
      const w = u.workspace_id;
      await rosterLock(c, w, false);
      await c.query(
        "DELETE FROM document_grants WHERE workspace_id=$1 AND expires_at<=now()",
        [w],
      );
      const {
        rows: [grant],
      } = await c.query(
        `INSERT INTO document_grants(workspace_id,object_id,actor_id)
   SELECT f.workspace_id,f.id,u.id ${visible} AND f.id=$3 RETURNING id AS grant_id,expires_at`,
        [w, u.id, id],
      );
      if (!grant) missing();
      await audit(c, req.id, w, u.id, "files.granted", id);
      return grant;
    });
  });
  app.get("/v1/documents/:grant", async (req, res) => {
    const { grant } = z.object({ grant: z.uuid() }).parse(req.params);
    const { file, bytes } = await tx(db, async (c) => {
      const u = await actor(c, req);
      const w = u.workspace_id;
      await rosterLock(c, w, false);
      const {
        rows: [file],
      } = await c.query<Stored>(
        `SELECT f.* ${visible} AND EXISTS(
    SELECT 1 FROM document_grants g WHERE g.workspace_id=$1 AND g.actor_id=$2 AND g.id=$3 AND g.object_id=f.id AND g.expires_at>clock_timestamp())
    FOR SHARE OF t,f,m,org,u`,
        [w, u.id, grant],
      );
      if (!file) missing();
      const bytes = await checkedBytes(file, store);
      if (
        !(
          await c.query(
            "SELECT 1 FROM document_grants WHERE workspace_id=$1 AND id=$2 AND expires_at>clock_timestamp()",
            [w, grant],
          )
        ).rowCount
      )
        missing();
      await audit(c, req.id, w, u.id, "files.downloaded", file.id);
      return { file, bytes };
    });
    return res
      .type("application/octet-stream")
      .header(
        "content-disposition",
        "attachment; filename*=UTF-8''" + encodeURIComponent(file.name),
      )
      .send(bytes);
  });
}
