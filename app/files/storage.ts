import { createHash } from "node:crypto";
import { open, mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { Problem } from "../http.ts";

export const maxBytes = 1024 * 1024;
export const description = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._()-]*$/u),
  mime: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(120)
    .regex(/^[\w.+-]+\/[\w.+-]+$/),
  bytes: z.number().int().min(1).max(maxBytes),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
});
export type ObjectInfo = z.infer<typeof description>;
export type ObjectKey = { workspace_id: string; id: string };
export type Stored = ObjectInfo & ObjectKey;
export const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
export function verify(
  info: Pick<ObjectInfo, "bytes" | "digest">,
  bytes: Buffer,
) {
  if (
    !bytes.length ||
    bytes.length > maxBytes ||
    bytes.length !== info.bytes ||
    digest(bytes) !== info.digest
  )
    throw new Problem(422, "Document size or digest does not match.");
}
export interface ObjectStore {
  publish(info: Stored, bytes: Buffer): Promise<void>;
  read(info: Stored): Promise<Buffer>;
  discard(key: ObjectKey): Promise<void>;
}
const root = fileURLToPath(
  new URL("../../.local/private-objects/", import.meta.url),
);
const uuid = z.uuid().toLowerCase();
// Both components are generated identifiers. A display name is never part of a path.
export function localObjects(directory = root): ObjectStore {
  const location = ({ workspace_id, id }: ObjectKey) =>
    join(directory, uuid.parse(workspace_id), uuid.parse(id));
  return {
    async publish(info, bytes) {
      verify(info, bytes);
      const file = location(info);
      await mkdir(join(directory, info.workspace_id.toLowerCase()), {
        recursive: true,
        mode: 0o700,
      });
      await writeFile(file + ".part", bytes, { mode: 0o600, flush: true });
      await rename(file + ".part", file);
    },
    async read(info) {
      const handle = await open(location(info), "r");
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > maxBytes || stat.size !== info.bytes)
          throw new Problem(422, "Document length changed.");
        const bytes = await handle.readFile();
        verify(info, bytes);
        return bytes;
      } finally {
        await handle.close();
      }
    },
    async discard(key) {
      const file = location(key);
      for (const target of [file + ".part", file]) {
        try {
          await unlink(target);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
        }
      }
    },
  };
}
export const objects = localObjects();
