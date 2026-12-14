import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { audit } from "../audit.ts";
import type { Command } from "../commands.ts";
import { tx } from "../database.ts";
import { missing, Problem } from "../http.ts";
import {
  description,
  objects,
  verify,
  type ObjectInfo,
  type Stored,
  type ObjectStore,
} from "./storage.ts";

// Commit this reservation before the independent byte transfer. An interrupted transfer remains discoverable.
export async function reserve({ c, user, trace }: Command, input: ObjectInfo) {
  const { name, mime, bytes, digest } = description.parse(input);
  const w = user.workspace_id;
  const {
    rows: [row],
  } = await c.query<{ id: string; expires_at: Date }>(
    `INSERT INTO private_objects(workspace_id,owner_id,name,mime,bytes,digest)
 VALUES($1,$2,$3,$4,$5,$6) RETURNING id,expires_at`,
    [w, user.id, name, mime, bytes, digest],
  );
  await audit(c, trace, w, user.id, "object.reserved", row.id);
  return row;
}

// Read for trusted processing only. Authorization and screening precede any user download.
export async function checkedBytes(info: Stored, store: ObjectStore = objects) {
  try {
    const bytes = await store.read(info);
    verify(info, bytes);
    return bytes;
  } catch {
    throw new Problem(409, "Document unavailable or changed.");
  }
}
export async function complete(
  { c, user, trace }: Command,
  id: string,
  bytes: Buffer,
  store: ObjectStore = objects,
) {
  const w = user.workspace_id;
  const {
    rows: [info],
  } = await c.query<Stored & { completed_at: Date | null }>(
    `SELECT * FROM private_objects WHERE workspace_id=$1 AND id=$2 AND owner_id=$3
 AND message_id IS NULL AND expires_at>clock_timestamp() FOR UPDATE`,
    [w, id, user.id],
  );
  if (!info) missing();
  verify(info, bytes);
  if (!info.completed_at) await store.publish(info, bytes);
  await checkedBytes(info, store);
  if (!info.completed_at) {
    const done = await c.query(
      "UPDATE private_objects SET completed_at=clock_timestamp() WHERE workspace_id=$1 AND id=$2 AND expires_at>clock_timestamp()",
      [w, id],
    );
    if (!done.rowCount) throw new Problem(409, "Upload expired. Start again.");
    await audit(c, trace, w, user.id, "object.completed", id);
  }
  return { id, bytes: info.bytes, digest: info.digest };
}
export async function stagedBytes(
  c: PoolClient,
  w: string,
  owner: string,
  id: string,
  store: ObjectStore = objects,
) {
  const {
    rows: [info],
  } = await c.query<Stored>(
    `SELECT * FROM private_objects WHERE workspace_id=$1 AND id=$2 AND owner_id=$3 AND completed_at IS NOT NULL
 AND expires_at>clock_timestamp() AND message_id IS NULL FOR SHARE`,
    [w, id, owner],
  );
  if (!info) missing();
  return checkedBytes(info, store);
}
export async function cleanup(
  db: Pool,
  w: string,
  store: ObjectStore = objects,
) {
  return tx(db, async (c) => {
    const { rows } = await c.query<Stored>(
      `SELECT * FROM private_objects WHERE workspace_id=$1 AND message_id IS NULL AND expires_at<=now()
 ORDER BY expires_at,id LIMIT 100 FOR UPDATE SKIP LOCKED`,
      [w],
    );
    for (const info of rows) {
      await store.discard(info);
      await c.query(
        "DELETE FROM private_objects WHERE workspace_id=$1 AND id=$2 AND message_id IS NULL",
        [w, info.id],
      );
      await audit(c, randomUUID(), w, null, "object.expired", info.id);
    }
    return rows.length;
  });
}
