import type { Email } from "postal-mime";
import type { Pool, PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { tx } from "../database.ts";
import { audit } from "../audit.ts";
import { enabled, policy, screen, type Policy } from "./screening.ts";
import {
  description,
  digest,
  objects,
  type ObjectStore,
  type Stored,
  type ObjectInfo,
} from "./storage.ts";
import { checkedBytes } from "./objects.ts";
import { Problem } from "../http.ts";
import { alternatives, formatReply } from "../mail/format.ts";

export type FileRef = ObjectInfo & { id: string };
export type Part = { info: ObjectInfo; data: Buffer };
export function snapshot({ id, name, mime, bytes, digest }: FileRef): FileRef {
  return { id, name, mime, bytes, digest };
}
export async function parseParts(parts: Email["attachments"], p: Policy) {
  if (parts.length > 3) return { reason: "file_count" };
  const uploads: Part[] = [];
  for (const part of parts) {
    if (typeof part.content === "string") return { reason: "file_encoding" };
    const data = Buffer.from(new Uint8Array(part.content));
    const info = description.safeParse({
      name: part.filename,
      mime: part.mimeType,
      bytes: data.length,
      digest: digest(data),
    });
    if (!info.success) return { reason: "file_metadata" };
    const result = await screen(p, info.data, data);
    if (result !== "clean") return { reason: "file_" + result };
    uploads.push({ data, info: info.data });
  }
  return { uploads };
}
type MailKey = { workspace_id: string; id: string };
export async function reserveParts(c: PoolClient, row: MailKey, parts: Part[]) {
  const files: Stored[] = [];
  for (const { info } of parts) {
    const {
      rows: [file],
    } = await c.query<Stored>(
      `INSERT INTO private_objects(workspace_id,inbound_id,name,mime,bytes,digest)
  VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
      [row.workspace_id, row.id, info.name, info.mime, info.bytes, info.digest],
    );
    files.push(file);
  }
  return files;
}
// After reservation commit, an interrupted transfer leaves a queued receipt for refetch and expiring objects.
export async function publishParts(
  db: Pool,
  row: MailKey,
  files: Stored[],
  parts: Part[],
  store: ObjectStore = objects,
) {
  const w = row.workspace_id;
  return tx(db, async (c) => {
    const pending = await c.query(
      `SELECT 1 FROM inbound_mail WHERE workspace_id=$1 AND id=$2 AND state='queued'
 AND content->'files'->0->>'id'=$3 FOR UPDATE`,
      [w, row.id, files[0].id],
    );
    if (!pending.rowCount) return null;
    const p = await policy(c, w, true);
    let reason: string | null = null;
    for (const [index, file] of files.entries()) {
      if (!enabled(p, file)) {
        reason = "file_unavailable";
        break;
      }
      const lock = await c.query(
        "SELECT 1 FROM private_objects WHERE workspace_id=$1 AND id=$2 AND inbound_id=$3 AND expires_at>now() FOR UPDATE",
        [w, file.id, row.id],
      );
      if (!lock.rowCount) {
        reason = "file_expired";
        break;
      }
      await store.publish(file, parts[index].data);
      await checkedBytes(file, store);
      await c.query(
        "UPDATE private_objects SET completed_at=now(),screening='clean',screened_version=$3 WHERE workspace_id=$1 AND id=$2",
        [w, file.id, p.version],
      );
    }
    const state = reason ? "held" : "ready";
    await c.query(
      "UPDATE inbound_mail SET state=$3,reason=$4 WHERE workspace_id=$1 AND id=$2",
      [w, row.id, state, reason],
    );
    await audit(c, randomUUID(), w, null, "mail." + state, row.id);
    return { id: row.id, state, reason };
  });
}
export async function checkParts(
  c: PoolClient,
  row: MailKey,
  files: FileRef[],
) {
  const p = await policy(c, row.workspace_id, true);
  const { rows } = await c.query<Stored>(
    `SELECT * FROM private_objects WHERE workspace_id=$1 AND inbound_id=$2 AND id=ANY($3::uuid[])
 AND screening='clean' AND completed_at IS NOT NULL AND message_id IS NULL AND expires_at>now() FOR UPDATE`,
    [row.workspace_id, row.id, files.map((f) => f.id)],
  );
  return rows.length === files.length && rows.every((f) => enabled(p, f));
}
export const maxMailBytes = 2 * 1024 * 1024;
// Reserve 32 KiB for bounded headers, references and MIME boundaries, including encoded display names.
export function checkSize(files: FileRef[], text: string, quote?: string) {
  const body = formatReply(text, quote);
  const length = Buffer.byteLength(
    alternatives("0".repeat(24), body.text, body.html).join("\r\n"),
  );
  const encoded = files.reduce((n, f) => {
    const chars = Math.ceil(f.bytes / 3) * 4;
    return n + chars + 2 * Math.ceil(chars / 76);
  }, 0);
  if (length + encoded + 32768 > maxMailBytes)
    throw new Problem(
      422,
      "Reduce the files. Encoded email must fit within 2 MiB.",
    );
}
export async function deliveryFiles(
  db: Pool,
  job: { workspace_id: string; ticket_id: string; message_id: string },
  files: FileRef[],
  store: ObjectStore = objects,
) {
  const w = job.workspace_id;
  const eligible = () =>
    db.query<Stored>(
      `SELECT f.* FROM private_objects f
 JOIN messages m ON (f.workspace_id,f.message_id,f.owner_id)=(m.workspace_id,m.id,m.author_id)
 JOIN tickets t ON (t.workspace_id,t.id)=(m.workspace_id,m.ticket_id)
 JOIN workspaces org ON org.id=t.workspace_id
 WHERE f.workspace_id=$1 AND m.ticket_id=$2 AND m.id=$3 AND m.visibility='public'
 AND staff_can_read(t.workspace_id,m.author_id,t.group_id,t.assignee_id)
 AND f.screening='clean' AND f.completed_at IS NOT NULL AND org.document_mode='simulated'
 AND f.mime=ANY(org.document_types) AND f.bytes<=org.document_limit`,
      [w, job.ticket_id, job.message_id],
    );
  const { rows } = await eligible();
  if (rows.length !== files.length) return null;
  const attachments = [];
  for (const expected of files) {
    const file = rows.find((r) => r.id === expected.id);
    if (
      !file ||
      JSON.stringify(snapshot(file)) !== JSON.stringify(snapshot(expected))
    )
      return null;
    attachments.push({
      ...expected,
      base64: (await checkedBytes(file, store)).toString("base64"),
    });
  }
  // Private storage may be slow. Recheck permissions after reading and before handing bytes to the adapter.
  const latest = await eligible();
  if (
    latest.rows.length !== files.length ||
    !latest.rows.every((row) =>
      files.some(
        (f) => JSON.stringify(snapshot(f)) === JSON.stringify(snapshot(row)),
      ),
    )
  )
    return null;
  return attachments;
}
