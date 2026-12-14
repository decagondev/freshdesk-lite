import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import type { Job, Outcome } from "./events.ts";
export const slack = "slack-urgent";
export const channels = z.enum(["#support", "#triage"]);
export async function enqueueSlack(c: PoolClient, w: string, id: string) {
  // One notification per ticket, including a later manual priority increase.
  await c.query(
    `INSERT INTO connector_jobs(workspace_id,destination,ticket_id,reference,channel)
 SELECT t.workspace_id,d.destination,t.id,t.number,d.channel FROM tickets t JOIN connector_destinations d ON d.workspace_id=t.workspace_id
 WHERE t.workspace_id=$1 AND t.id=$2 AND t.priority='urgent' AND d.state='active' AND d.destination=$3
 FOR SHARE OF d ON CONFLICT(workspace_id,destination,ticket_id) DO NOTHING`,
    [w, id, slack],
  );
}
export function alert(job: Job) {
  return {
    channel: channels.parse(job.channel),
    reference: job.reference,
    priority: "urgent",
    link:
      "http://127.0.0.1:" +
      (process.env.DESK_PORT || "4190") +
      "/?ticket=" +
      job.ticket_id,
  };
}
export async function simulateSlack(db: Pool, job: Job): Promise<Outcome> {
  if (!channels.safeParse(job.channel).success) return "rejected";
  const { rowCount } = await db.query(
    "INSERT INTO simulated_receipts(workspace_id,event_id,destination,payload) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
    [job.workspace_id, job.event_id, slack, alert(job)],
  );
  return rowCount ? "accepted" : "duplicate";
}
