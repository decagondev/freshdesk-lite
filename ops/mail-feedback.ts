import { randomUUID } from "node:crypto";
import { database } from "../app/database.ts";
import { recordFeedback } from "../app/mail/feedback.ts";

const db = database();
try {
  const [ref, outcome] = process.argv.slice(2);
  if (!/^[1-9]\d{0,8}$/.test(ref))
    throw Error("Use a North staging ticket number and outcome.");
  const {
    rows: [job],
  } = await db.query(
    `SELECT o.provider_id,o.payload->>'to' AS recipient FROM mail_outbox o
 JOIN tickets t ON (o.workspace_id,o.ticket_id)=(t.workspace_id,t.id) JOIN workspaces w ON w.id=t.workspace_id
 WHERE w.slug='north' AND t.number=$1 AND o.provider_id IS NOT NULL ORDER BY o.created_at DESC LIMIT 1`,
    [ref],
  );
  if (!job) throw Error("No simulated send receipt for this reference");
  await recordFeedback(
    db,
    {
      eventId: randomUUID(),
      providerId: job.provider_id,
      recipient: job.recipient,
      outcome,
    },
    randomUUID(),
  );
  console.log("Recorded local outcome. Refresh the ticket for details.");
} finally {
  await db.end();
}
