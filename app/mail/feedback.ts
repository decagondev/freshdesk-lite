import type { Pool, PoolClient } from "pg";
import { tx } from "../database.ts";
import { z } from "zod";
import { audit } from "../audit.ts";
import { Problem } from "../http.ts";

const key = z.string().regex(/^[A-Za-z0-9._:-]{1,160}$/);
const schema = z
  .object({
    eventId: key,
    providerId: key,
    recipient: z.email().toLowerCase(),
    outcome: z.enum(["deferred", "delivered", "bounce", "complaint"]),
  })
  .strict();
export const advice =
  "Email blocked. Ask an administrator to review the delivery history and verify a corrected address.";
export async function canQueue(c: PoolClient, w: string, recipient: string) {
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,1))", [
    w + recipient,
  ]);
  if (
    (
      await c.query(
        "SELECT 1 FROM mail_suppression WHERE workspace_id=$1 AND recipient=$2",
        [w, recipient],
      )
    ).rowCount
  )
    throw new Problem(409, advice);
}
export async function recordFeedback(db: Pool, input: unknown, trace: string) {
  const { eventId, providerId, recipient, outcome } = schema.parse(input);
  await tx(db, async (c) => {
    const added = await c.query(
      `INSERT INTO mail_feedback(event_id,provider_id,recipient,outcome) VALUES($1,$2,$3,$4)
    ON CONFLICT DO NOTHING`,
      [eventId, providerId, recipient, outcome],
    );
    if (added.rowCount) await reconcile(c, providerId, trace);
  });
}
// The provider callback can arrive before the worker saves its receipt.
export async function reconcile(
  c: PoolClient,
  providerId: string,
  trace: string,
) {
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,2))", [
    providerId,
  ]);
  const {
    rows: [job],
  } = await c.query(
    `SELECT id,workspace_id,payload->>'to' AS recipient FROM mail_outbox
 WHERE provider_id=$1`,
    [providerId],
  );
  if (!job) return;
  const added = await c.query(
    "UPDATE mail_feedback SET job_id=$2 WHERE job_id IS NULL AND provider_id=$1 AND recipient=$3",
    [providerId, job.id, job.recipient],
  );
  if (!added.rowCount) return;
  const {
    rows: [{ outcome }],
  } = await c.query(
    `SELECT outcome FROM mail_feedback WHERE job_id=$1 ORDER BY
  CASE outcome WHEN 'complaint' THEN 4 WHEN 'bounce' THEN 3 WHEN 'delivered' THEN 2 ELSE 1 END DESC LIMIT 1`,
    [job.id],
  );
  const w = job.workspace_id;
  if (outcome === "bounce" || outcome === "complaint") {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,1))", [
      w + job.recipient,
    ]);
    await c.query(
      `INSERT INTO mail_suppression(workspace_id,recipient,reason) VALUES($1,$2,$3)
    ON CONFLICT(workspace_id,recipient) DO UPDATE SET reason='complaint' WHERE excluded.reason='complaint'`,
      [w, job.recipient, outcome],
    );
    await c.query(
      `UPDATE mail_outbox SET state='suppressed',next_attempt=NULL
    WHERE workspace_id=$1 AND payload->>'to'=$2 AND state='queued'`,
      [w, job.recipient],
    );
  }
  await c.query("UPDATE mail_outbox SET state=$2 WHERE id=$1", [
    job.id,
    outcome,
  ]);
  await audit(c, trace, w, null, "mail." + outcome, job.id);
}
