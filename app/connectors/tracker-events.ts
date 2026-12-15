import { z } from "zod";
import type { PoolClient } from "pg";
import { missing, Problem } from "../http.ts";
import { issueKey } from "./tracker.ts";

export const excerpt = z
  .string()
  .trim()
  .min(1)
  .max(800)
  .refine((s) => !s.includes("\0"));
export const mapping = {
  in_progress: "open",
  waiting: "pending",
  done: "resolved",
} as const;
const position = z.number().int().positive().max(2147483647);
const base = {
  key: issueKey,
  id: z.uuid(),
  origin: z.enum(["desk", "tracker"]),
};
export const update = z.discriminatedUnion("kind", [
  z.strictObject({
    ...base,
    kind: z.literal("status"),
    sequence: position,
    status: z.enum(["in_progress", "waiting", "done"]),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("comment"),
    comment: excerpt,
    private: z.boolean(),
  }),
]);
export async function currentStatus(c: PoolClient, w: string, key: string) {
  const {
    rows: [latest],
  } = await c.query<{
    event_id: string;
    sequence: number;
    status: keyof typeof mapping;
    origin: string;
  }>(
    "SELECT event_id,sequence,status,origin FROM tracker_events WHERE workspace_id=$1 AND issue_key=$2 AND sequence IS NOT NULL ORDER BY sequence DESC LIMIT 1",
    [w, key],
  );
  return latest;
}
// Simulated provider inbox. A private event reserves its ID without retaining its text.
export async function receiveTracker(
  c: PoolClient,
  w: string,
  e: z.infer<typeof update>,
) {
  if (e.origin === "desk") return "echo";
  if (
    !(
      await c.query(
        "SELECT 1 FROM simulated_tracker WHERE workspace_id=$1 AND issue_key=$2 FOR UPDATE",
        [w, e.key],
      )
    ).rowCount
  )
    missing();
  if (
    (
      await c.query(
        "SELECT 1 FROM tracker_events WHERE workspace_id=$1 AND event_id=$2",
        [w, e.id],
      )
    ).rowCount
  )
    return "duplicate";
  const last = await currentStatus(c, w, e.key);
  const stale = e.kind === "status" && e.sequence <= (last?.sequence ?? 0);
  const saved = await c.query(
    `INSERT INTO tracker_events(workspace_id,issue_key,event_id,origin,sequence,status,comment)
 VALUES($1,$2,$3,'tracker',$4,$5,$6) ON CONFLICT DO NOTHING`,
    [
      w,
      e.key,
      e.id,
      e.kind === "status" && !stale ? e.sequence : null,
      e.kind === "status" && !stale ? e.status : null,
      e.kind === "comment" && !e.private ? e.comment : null,
    ],
  );
  if (!saved.rowCount) return "duplicate";
  return stale
    ? "stale"
    : e.kind === "comment" && e.private
      ? "private"
      : "received";
}
export function checkPosition(
  current: Awaited<ReturnType<typeof currentStatus>>,
  sequence: number,
) {
  if (sequence !== (current?.sequence ?? 0))
    throw new Problem(409, "Engineering status changed. Refresh first.");
}
