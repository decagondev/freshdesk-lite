import sharp from "sharp";
import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import { type ObjectInfo, maxBytes } from "./storage.ts";

const types = ["text/plain", "image/png", "image/jpeg"] as const;
export const policySchema = z
  .strictObject({
    mode: z.enum(["off", "simulated", "outage"]),
    types: z
      .array(z.enum(types))
      .max(3)
      .refine((list) => new Set(list).size === list.length),
    limit: z.number().int().positive().max(maxBytes),
    version: z.number().int().positive(),
  })
  .refine((p) => p.mode === "off" || p.types.length > 0);
export type Policy = z.infer<typeof policySchema>;
export async function policy(c: PoolClient | Pool, w: string, lock = false) {
  const {
    rows: [row],
  } = await c.query<Policy>(
    `SELECT document_mode AS mode,document_types AS types,document_limit AS "limit",document_version AS version FROM workspaces WHERE id=$1` +
      (lock ? " FOR SHARE" : ""),
    [w],
  );
  return row;
}
export function enabled(p: Policy, info: Pick<ObjectInfo, "bytes" | "mime">) {
  return (
    p.mode === "simulated" &&
    info.bytes <= p.limit &&
    p.types.some((m) => m === info.mime)
  );
}
export async function screen(p: Policy, info: ObjectInfo, bytes: Buffer) {
  if (bytes.length > maxBytes || bytes.length > p.limit) return "oversized";
  if (!p.types.some((type) => type === info.mime)) return "unsupported";
  if (p.mode !== "simulated") return "unavailable";
  const ext = info.name.toLowerCase().split(".").at(-1);
  if (!info.name.includes(".")) return "mismatch";
  try {
    if (info.mime === "text/plain") {
      if (ext !== "txt") return "mismatch";
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (
        !text.trim() ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)
      )
        return "mismatch";
    } else {
      const image = sharp(bytes, {
        limitInputPixels: 4000000,
        failOn: "warning",
      });
      const meta = await image.metadata();
      if (
        "image/" + meta.format !== info.mime ||
        (meta.pages ?? 1) !== 1 ||
        !(meta.format === "png"
          ? ext === "png"
          : ext === "jpg" || ext === "jpeg")
      )
        return "mismatch";
      await image.stats();
    }
  } catch {
    return "mismatch";
  }
  // Synthetic verdict marker only. No live scanning provider is connected.
  return bytes.includes("SIMULATED-REJECT") ? "rejected" : "clean";
}
