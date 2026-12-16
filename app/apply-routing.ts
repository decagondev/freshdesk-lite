import type { PoolClient } from "pg";
import { activeStaff, currentRouting, decide } from "./routing.ts";

// The caller owns the workspace counter lock and the uncommitted ticket.
export async function routeNew(c: PoolClient, w: string, id: string) {
  const {
    rows: [ticket],
  } = await c.query<{
    subject: string;
    mailbox: string | null;
    group_id: string | null;
    answers: Record<string, string>;
  }>(
    `SELECT t.subject,t.group_id,(SELECT jsonb_object_agg(a.field_id,a.value) FROM ticket_answers a WHERE a.workspace_id=t.workspace_id AND a.ticket_id=t.id AND jsonb_typeof(a.value)='string') AS answers,CASE WHEN t.source='email' AND m.channel LIKE 'email:%'
 THEN substring(m.channel FROM 7) END AS mailbox FROM tickets t
 JOIN members m ON (m.workspace_id,m.id)=(t.workspace_id,t.requester_id)
 WHERE t.workspace_id=$1 AND t.id=$2 AND t.version=1`,
    [w, id],
  );
  if (!ticket) return;
  const config = await currentRouting(c, w);
  const decision = await decide(c, w, config, ticket, true);
  const match =
    decision.reason === "matched" || decision.reason === "inactive_target"
      ? decision
      : null;
  const specialist = match?.specialist;
  const destination = specialist?.group ?? ticket.group_id;
  const target = match?.action.assignee ?? null;
  const inactive =
    target &&
    (!(await activeStaff(c, w, [target], true)) ||
      !(
        await c.query(
          "SELECT staff_can_read($1,$2,$3,$2) AND ($3::uuid IS NULL OR EXISTS(SELECT 1 FROM group_members WHERE workspace_id=$1 AND group_id=$3 AND member_id=$2)) AS allowed",
          [w, target, destination],
        )
      ).rows[0].allowed);
  // Only the transaction inserting the decision may set initial properties.
  await c.query(
    `WITH recorded AS (
 INSERT INTO routing_decisions(workspace_id,ticket_id,version,position,reason,assignee_id,priority,specialist)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(workspace_id,ticket_id) DO NOTHING
 RETURNING assignee_id,priority,specialist)
 UPDATE tickets t SET assignee_id=r.assignee_id,priority=r.priority,group_id=coalesce((r.specialist->>'group')::uuid,t.group_id) FROM recorded r
 WHERE t.workspace_id=$1 AND t.id=$2 AND t.version=1 AND
 (r.assignee_id IS NOT NULL OR r.priority<>t.priority)`,
    [
      w,
      id,
      config.version || null,
      match?.position ?? null,
      inactive ? "inactive_target" : decision.reason,
      inactive ? null : target,
      match?.action.priority ?? "normal",
      inactive && specialist
        ? { fallback: "No eligible specialist" }
        : (specialist ?? null),
    ],
  );
}
