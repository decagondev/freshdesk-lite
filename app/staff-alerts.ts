import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { command, type Command } from "./commands.ts";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { missing } from "./http.ts";

type Alert = "assigned" | "customer_reply";
export async function staffTarget(
  c: PoolClient,
  w: string,
  ticket: string,
  kind: Alert,
  version: number,
) {
  const {
    rows: [target],
  } = await c.query(
    `SELECT m.id,m.email AS recipient,t.number FROM tickets t
 JOIN members m ON (t.workspace_id,t.assignee_id)=(m.workspace_id,m.id)
 WHERE t.workspace_id=$1 AND t.id=$2 AND m.role IN ('agent','admin') AND m.active AND t.status<>'closed'
 AND staff_can_read(t.workspace_id,m.id,t.group_id,t.assignee_id)
 AND CASE WHEN $3='assigned' THEN m.notify_assignments ELSE m.notify_replies END
 AND (t.group_id IS NULL OR EXISTS(SELECT 1 FROM group_members gm JOIN support_groups g
 ON (g.workspace_id,g.id)=(gm.workspace_id,gm.group_id)
 WHERE g.workspace_id=t.workspace_id AND gm.member_id=m.id AND gm.group_id=t.group_id AND g.active))
 AND NOT EXISTS(SELECT 1 FROM mail_suppression s WHERE s.workspace_id=m.workspace_id AND s.recipient=m.email)
 AND NOT EXISTS(SELECT 1 FROM ticket_changes x WHERE x.workspace_id=t.workspace_id AND x.ticket_id=t.id AND x.version>$4
 AND x.before_values->>'assignee_id' IS DISTINCT FROM x.after_values->>'assignee_id')
 FOR SHARE OF t,m`,
    [w, ticket, kind, version],
  );
  return target;
}
export async function alertStaff(
  { c, user }: Command,
  ticket: string,
  version: number,
  kind: Alert,
) {
  const w = user.workspace_id;
  const target = await staffTarget(c, w, ticket, kind, version);
  if (!target) return;
  await c.query(
    `WITH event AS (
 INSERT INTO notification_events(workspace_id,ticket_id,version,kind) VALUES($1,$2,$3,$4)
 ON CONFLICT DO NOTHING RETURNING id)
 INSERT INTO notification_outbox(workspace_id,event_id,member_id,recipient,audience)
 SELECT $1,id,$5,$6,'staff' FROM event`,
    [w, ticket, version, kind, target.id, target.recipient],
  );
}
export function staffText(kind: Alert, id: string) {
  const message =
    kind === "assigned"
      ? "A request was assigned to you."
      : "A customer replied to your request.";
  const port = Number(process.env.DESK_PORT || 4190);
  return (
    message +
    " Open the staff desk at http://127.0.0.1:" +
    port +
    "/?ticket=" +
    id
  );
}
export function staffAlerts(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/alerts";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    return (
      (
        await db.query(
          "SELECT notify_assignments AS assignments,notify_replies AS replies FROM members WHERE workspace_id=$1 AND id=$2 AND active",
          [user.workspace_id, user.id],
        )
      ).rows[0] ?? missing()
    );
  });
  app.post(path, async (req) => {
    const input = z
      .strictObject({ assignments: z.boolean(), replies: z.boolean() })
      .parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "staff.alerts",
      input,
      async ({ c, user, trace }) => {
        const keys = [
          user.workspace_id,
          user.id,
          input.assignments,
          input.replies,
        ];
        const changed = await c.query(
          "UPDATE members SET notify_assignments=$3,notify_replies=$4 WHERE workspace_id=$1 AND id=$2 AND active",
          keys,
        );
        if (!changed.rowCount) missing();
        await c.query(
          `UPDATE notification_outbox o SET state='suppressed' FROM notification_events e
 WHERE o.workspace_id=$1 AND o.member_id=$2 AND o.audience='staff' AND o.state='queued'
 AND (e.workspace_id,e.id)=(o.workspace_id,o.event_id)
 AND ((e.kind='assigned' AND NOT $3) OR (e.kind='customer_reply' AND NOT $4))`,
          keys,
        );
        await audit(
          c,
          trace,
          user.workspace_id,
          user.id,
          "staff.alerts_changed",
          user.id,
        );
        return input;
      },
    );
  });
}
