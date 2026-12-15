import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Pool } from "pg";
import { tx } from "../database.ts";
import { audit } from "../audit.ts";

export const issueKey = z.string().regex(/^ENG-[1-9][0-9]{0,9}$/);
type Request = {
  workspace: string;
  operation: string;
  summary: string;
  key: string | null;
};
type Result = { key: string } | "unknown" | "denied" | "absent";
export interface Tracker {
  submit(input: Request): Promise<Result>;
  lookup(
    input: Pick<Request, "workspace" | "operation" | "key">,
  ): Promise<Result>;
}
export function simulatedTracker(db: Pool): Tracker {
  async function lookup({
    workspace,
    operation,
    key,
  }: Pick<Request, "workspace" | "operation" | "key">): Promise<Result> {
    const {
      rows: [row],
    } = await db.query(
      `SELECT issue_key AS key FROM simulated_tracker WHERE workspace_id=$1
 AND CASE WHEN $3::text IS NULL THEN operation=$2 ELSE issue_key=$3 END`,
      [workspace, operation, key],
    );
    return row ?? "absent";
  }
  return {
    lookup,
    async submit(input) {
      if (input.key) return lookup(input);
      const {
        rows: [row],
      } = await db.query(
        `INSERT INTO simulated_tracker(workspace_id,issue_key,operation,summary)
 VALUES($1,'ENG-'||nextval('simulated_tracker_number'),$2,$3)
 ON CONFLICT(workspace_id,operation) DO UPDATE SET operation=excluded.operation RETURNING issue_key AS key`,
        [input.workspace, input.operation, input.summary],
      );
      return row;
    },
  };
}

export async function dispatchTracker(
  db: Pool,
  tracker: Tracker = simulatedTracker(db),
) {
  const task = await tx(db, async (c) => {
    const {
      rows: [job],
    } =
      await c.query(`SELECT l.*,r.summary,r.requested_key,r.actor_id,r.version FROM tracker_links l
 JOIN tracker_reviews r ON r.workspace_id=l.workspace_id AND r.id=l.review_id
 WHERE l.state IN ('queued','checking') OR (l.state='sending' AND l.updated_at<now()-interval '1 minute')
 ORDER BY l.updated_at,l.ticket_id LIMIT 1 FOR UPDATE OF l SKIP LOCKED`);
    if (!job) return null;
    const w = job.workspace_id,
      id = job.ticket_id,
      check = job.state === "checking";
    const allowed = await c.query(
      `SELECT 1 FROM tickets t JOIN connector_destinations d ON d.workspace_id=t.workspace_id AND d.destination='jira'
 WHERE t.workspace_id=$1 AND t.id=$2 AND d.state='active' AND staff_can_read(t.workspace_id,$3,t.group_id,t.assignee_id)
 AND ($4 OR (t.version=$5 AND t.status<>'closed'))`,
      [w, id, job.actor_id, check, job.version],
    );
    const state =
      job.state === "sending"
        ? "uncertain"
        : allowed.rowCount
          ? "sending"
          : check
            ? "uncertain"
            : "denied";
    await c.query(
      "UPDATE tracker_links SET state=$3,updated_at=clock_timestamp() WHERE workspace_id=$1 AND ticket_id=$2",
      [w, id, state],
    );
    await audit(c, randomUUID(), w, null, "tracker." + state, id);
    if (state !== "sending") return state;
    return {
      w,
      id,
      check,
      review: job.review_id,
      input: {
        workspace: w,
        operation: id,
        summary: job.summary,
        key: job.requested_key,
      } as Request,
    };
  });
  if (!task || typeof task === "string") return task;
  const { w, id, input, check } = task;
  let outcome: Result = "unknown",
    timer: NodeJS.Timeout | undefined;
  try {
    outcome = await Promise.race([
      check
        ? tracker.lookup({
            workspace: w,
            operation: input.operation,
            key: input.key,
          })
        : tracker.submit(input),
      new Promise<"unknown">((resolve) => {
        timer = setTimeout(() => resolve("unknown"), 3000);
      }),
    ]);
  } catch {
    outcome = "unknown";
  } finally {
    clearTimeout(timer);
  }
  const key =
    typeof outcome === "object" &&
    outcome &&
    issueKey.safeParse(outcome.key).success &&
    (!input.key || input.key === outcome.key)
      ? outcome.key
      : null;
  const state = key
    ? "linked"
    : outcome === "absent"
      ? "absent"
      : outcome === "denied" && !check
        ? "denied"
        : "uncertain";
  return tx(db, async (c) => {
    const { rowCount } = await c.query(
      `UPDATE tracker_links SET state=$4,issue_key=$5,updated_at=clock_timestamp()
 WHERE workspace_id=$1 AND ticket_id=$2 AND review_id=$3 AND state='sending'`,
      [w, id, task.review, state, key],
    );
    if (!rowCount) return "superseded";
    await audit(c, randomUUID(), w, null, "tracker." + state, id);
    return state;
  });
}
