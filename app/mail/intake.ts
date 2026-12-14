import type { PoolClient } from "pg";
import type { Inbound } from "./threading.ts";

export function deliveryReport(key: string, value: string) {
  return (
    (key === "return-path" && value.trim() === "<>") ||
    (key === "content-type" &&
      /^(?:multipart\/report|message\/(?:global-)?delivery-status)(?:\s*;|$)/i.test(
        value.trim(),
      ))
  );
}
export function possibleAutomation(address: string, subject: string) {
  return (
    /^(?:mailer-daemon|postmaster)@/i.test(address) ||
    /^(?:(?:re|fw|fwd)\s*:\s*)*(?:out of (?:the )?office|automatic reply|auto[ -]?reply|vacation (?:reply|response)|undeliverable|mail delivery (?:failed|failure)|delivery status notification|returned mail)\b/i.test(
      subject,
    )
  );
}

// Only count valid, distinct intake, once threading has resolved and before any ticket or notice exists.
export async function admit(c: PoolClient, row: Inbound, now: () => Date) {
  const {
    workspace_id: w,
    mailbox,
    content: { address },
  } = row;
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,44))", [
    JSON.stringify([w, mailbox, address]),
  ]);
  const at = now();
  const {
    rows: [{ full }],
  } = await c.query(
    `SELECT EXISTS(
 SELECT 1 FROM inbound_mail WHERE workspace_id=$1 AND mailbox=$2 AND content->>'address'=$3
 AND admitted_at > $4::timestamptz-interval '60 seconds' OFFSET 11) AS full`,
    [w, mailbox, address, at],
  );
  if (full) return false;
  await c.query(
    "UPDATE inbound_mail SET admitted_at=$2 WHERE id=$1 AND workspace_id=$3",
    [row.id, at, w],
  );
  return true;
}
