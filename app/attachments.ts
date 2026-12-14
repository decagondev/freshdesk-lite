import sharp from "sharp";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { Problem, missing } from "./http.ts";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { tx } from "./database.ts";

const cap = 512 * 1024;
export const upload = z
  .object({ mime: z.string().max(120), base64: z.string().max(1500000) })
  .strict();
export type Upload = z.infer<typeof upload>;
export type Scanned = { status: string; clean?: string };
export async function scan(file: Upload, mode: string): Promise<Scanned> {
  if (mode !== "simulated") return { status: "unavailable" };
  if (file.base64.length > Math.ceil(cap / 3) * 4)
    return { status: "oversized" };
  if (!["image/png", "image/jpeg"].includes(file.mime))
    return { status: "unsupported" };
  const bytes = Buffer.from(file.base64, "base64");
  if (bytes.length > cap) return { status: "oversized" };
  if (bytes.toString("base64") !== file.base64) return { status: "rejected" };
  try {
    const image = sharp(bytes, {
      limitInputPixels: 4000000,
      failOn: "warning",
    });
    const info = await image.metadata();
    if (file.mime !== "image/" + info.format || (info.pages ?? 1) !== 1)
      return { status: "rejected" };
    const png = await image.rotate().png().toBuffer();
    if (png.length > cap) return { status: "oversized" };
    return { status: "available", clean: png.toString("base64") };
  } catch {
    return { status: "rejected" };
  }
}
export async function saveImage(
  c: PoolClient,
  w: string,
  message: string,
  file: Upload | Scanned,
) {
  const {
    rows: [{ screenshot_mode: mode }],
  } = await c.query("SELECT screenshot_mode FROM workspaces WHERE id=$1", [w]);
  if (mode === "off" && "base64" in file)
    throw new Problem(409, "Screenshot uploads are disabled");
  const result =
    mode !== "simulated"
      ? { status: "unavailable", clean: null }
      : "base64" in file
        ? await scan(file, mode)
        : file;
  await c.query(
    "UPDATE messages SET attachment_status=$3 WHERE workspace_id=$1 AND id=$2",
    [w, message, result.status],
  );
  if (result.clean)
    await c.query(
      "INSERT INTO screenshots(workspace_id,message_id,bytes) VALUES($1,$2,$3)",
      [w, message, Buffer.from(result.clean, "base64")],
    );
}
// Both grant and redemption require a live session, the enabled workspace and the original message visibility.
const visible = `FROM screenshots a JOIN messages m ON (a.workspace_id,a.message_id)=(m.workspace_id,m.id)
 JOIN tickets t ON (t.workspace_id,t.id)=(m.workspace_id,m.ticket_id)
 JOIN members u ON u.workspace_id=t.workspace_id AND u.id=$2 AND u.active
 JOIN workspaces w ON w.id=t.workspace_id AND w.screenshot_mode='simulated'
 WHERE w.id=$1 AND m.attachment_status='available' AND
 (staff_can_read(t.workspace_id,u.id,t.group_id,t.assignee_id) OR (u.role='requester' AND t.requester_id=u.id AND m.visibility='public'))`;
export function attachments(app: FastifyInstance, db: Pool) {
  app.post("/v1/screenshots/:id/grant", async (req) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    return tx(db, async (c) => {
      const u = await actor(c, req);
      await c.query("DELETE FROM screenshot_grants WHERE expires_at<=now()");
      const {
        rows: [row],
      } = await c.query(
        `INSERT INTO screenshot_grants(workspace_id,message_id,actor_id)
     SELECT a.workspace_id,a.message_id,u.id ${visible} AND m.id=$3 RETURNING grant_id`,
        [u.workspace_id, u.id, id],
      );
      if (!row) missing();
      await audit(c, req.id, u.workspace_id, u.id, "attachment.granted", id);
      return row;
    });
  });
  app.get("/v1/screenshots/:grant", async (req, res) => {
    const { grant } = z.object({ grant: z.uuid() }).parse(req.params);
    const u = await actor(db, req);
    const {
      rows: [file],
    } = await db.query(
      `SELECT a.bytes ${visible} AND EXISTS(
   SELECT 1 FROM screenshot_grants g WHERE g.grant_id=$3 AND g.actor_id=$2 AND g.workspace_id=$1 AND g.message_id=a.message_id AND g.expires_at>now())`,
      [u.workspace_id, u.id, grant],
    );
    if (!file) missing();
    return res
      .type("image/png")
      .header("content-disposition", 'attachment; filename="screenshot.png"')
      .send(file.bytes);
  });
}
