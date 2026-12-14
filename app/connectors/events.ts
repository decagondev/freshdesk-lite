import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { slack, simulateSlack } from "./slack.ts";
import { z } from "zod";
import type { Pool, PoolClient } from "pg";

export const approved = z.enum(["local-events", "local-archive"]);
export const destinations = z.enum([...approved.options, slack]);
export type Destination = z.infer<typeof destinations>;
export type Job = {
  workspace_id: string;
  destination: Destination;
  channel: string | null;
  event_id: string;
  ticket_id: string;
  reference: number;
  occurred_at: Date;
  lease: string;
  attempts: number;
};
export type Outcome =
  "accepted" | "duplicate" | "timeout" | "transient" | "rejected";
export type Provider = (job: Job, signal: AbortSignal) => Promise<Outcome>;
export async function enqueueEvents(c: PoolClient, w: string, id: string) {
  await c.query(
    `INSERT INTO connector_jobs(workspace_id,destination,ticket_id,reference)
 SELECT t.workspace_id,d.destination,t.id,t.number FROM tickets t JOIN connector_destinations d ON d.workspace_id=t.workspace_id
 WHERE t.workspace_id=$1 AND t.id=$2 AND d.state='active' AND d.destination=ANY($3::text[])
 ON CONFLICT(workspace_id,destination,ticket_id) DO NOTHING`,
    [w, id, approved.options],
  );
}
const schema = z
  .object({
    type: z.literal("ticket.created.v1"),
    event_id: z.uuid(),
    ticket: z.number().int().positive(),
    occurred_at: z.iso.datetime(),
  })
  .strict();
export type Envelope = { body: string; signature: string };
export function mac(secret: Buffer, body: string) {
  return createHmac("sha256", secret).update(body).digest();
}
export function sign(job: Job, secret: Buffer): Envelope {
  const body = JSON.stringify(
    schema.parse({
      type: "ticket.created.v1",
      event_id: job.event_id,
      ticket: job.reference,
      occurred_at: job.occurred_at.toISOString(),
    }),
  );
  return { body, signature: mac(secret, body).toString("hex") };
}
export async function consume(
  db: Pool,
  workspace: string,
  destination: Destination,
  secret: Buffer,
  envelope: Envelope,
): Promise<Outcome> {
  const { body, signature } = envelope;
  if (
    !/^[a-f0-9]{64}$/.test(signature) ||
    !timingSafeEqual(mac(secret, body), Buffer.from(signature, "hex"))
  )
    return "rejected";
  const payload = schema.parse(JSON.parse(body));
  const { rowCount } = await db.query(
    "INSERT INTO simulated_receipts(workspace_id,event_id,destination,payload) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
    [workspace, payload.event_id, destination, payload],
  );
  return rowCount ? "accepted" : "duplicate";
}
// Local consumer and sender share a per-process test key. No network transport.
export function localProvider(db: Pool): Provider {
  const seed = randomBytes(32);
  return async (job) => {
    if (job.destination === slack) return simulateSlack(db, job);
    const secret = mac(seed, job.workspace_id + "/" + job.destination);
    return consume(
      db,
      job.workspace_id,
      job.destination,
      secret,
      sign(job, secret),
    );
  };
}
