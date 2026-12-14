import type { Pool, PoolClient } from "pg";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { command, type Command } from "./commands.ts";
import { audit } from "./audit.ts";
import { actor } from "./identity.ts";
import { tx } from "./database.ts";
import { staffAlerts, staffTarget, staffText } from "./staff-alerts.ts";
import { localSender } from "./mail/simulator.ts";

const copy = {
  received: "We received your support request.",
  reply: "Support replied to your request.",
  resolved: "Support marked your request as resolved.",
};
type Kind = keyof typeof copy;
async function customer(c: PoolClient, w: string, ticket: string) {
  // Resolve only the original verified author, never a linked contact or company peer.
  const {
    rows: [person],
  } = await c.query(
    `SELECT m.id,coalesce(m.channel_address,m.email) AS recipient,t.source,t.number
 FROM tickets t JOIN members m ON (m.workspace_id,m.id)=(t.workspace_id,t.requester_id)
 JOIN contacts p ON (p.workspace_id,p.author_id)=(m.workspace_id,m.id)
 JOIN contact_channels h ON (h.workspace_id,h.contact_id)=(p.workspace_id,p.id)
 AND h.channel=coalesce(m.channel,'portal') AND h.address=coalesce(m.channel_address,m.email)
 WHERE t.workspace_id=$1 AND t.id=$2 AND m.role='requester' AND
 ((m.channel IS NULL AND m.active AND h.evidence IN ('portal','widget')) OR
 (m.channel LIKE 'email:%' AND h.evidence='mail'))
 AND NOT EXISTS(SELECT 1 FROM mail_suppression s WHERE s.workspace_id=t.workspace_id AND s.recipient=h.address)`,
    [w, ticket],
  );
  return person;
}
export async function notifyCustomer(
  { c, user }: Command,
  ticket: string,
  version: number,
  kind: Kind,
) {
  const w = user.workspace_id;
  const {
    rows: [event],
  } = await c.query(
    `INSERT INTO notification_events(workspace_id,ticket_id,version,kind)
 SELECT id,$2,$3,$4 FROM workspaces WHERE id=$1 AND customer_updates ON CONFLICT DO NOTHING RETURNING id`,
    [w, ticket, version, kind],
  );
  if (!event) return;
  const target = await customer(c, w, ticket);
  // A public email reply already has a durable job and messaging uses its own channel.
  if (!target || (kind === "reply" && target.source === "email")) return;
  await c.query(
    `INSERT INTO notification_outbox(workspace_id,event_id,member_id,recipient,audience)
 VALUES($1,$2,$3,$4,'customer')`,
    [w, event.id, target.id, target.recipient],
  );
}
async function next(c: PoolClient, workspace: string | null) {
  const {
    rows: [job],
  } = await c.query(
    `SELECT n.*,e.ticket_id,e.kind,e.version,w.customer_updates,b.sender
 FROM notification_outbox n JOIN notification_events e ON (e.workspace_id,e.id)=(n.workspace_id,n.event_id)
 JOIN tickets t ON (t.workspace_id,t.id)=(e.workspace_id,e.ticket_id)
 LEFT JOIN mailboxes b ON (b.workspace_id,b.address)=(t.workspace_id,t.mailbox)
 JOIN members member ON (member.workspace_id,member.id)=(n.workspace_id,n.member_id)
 JOIN workspaces w ON w.id=n.workspace_id WHERE n.state='queued' AND NOT w.mail_paused
 AND (n.audience='staff' OR t.source<>'email' OR b.active)
 AND ($1::uuid IS NULL OR n.workspace_id=$1) ORDER BY e.created_at,n.id LIMIT 1 FOR SHARE OF w,t,member SKIP LOCKED FOR UPDATE OF n SKIP LOCKED`,
    [workspace],
  );
  if (!job) return null;
  const w = job.workspace_id;
  const target =
    job.audience === "staff"
      ? await staffTarget(c, w, job.ticket_id, job.kind, job.version)
      : job.customer_updates
        ? await customer(c, w, job.ticket_id)
        : null;
  const eligible =
    target?.id === job.member_id && target?.recipient === job.recipient;
  const state = eligible ? "accepted" : "suppressed";
  // Local-only provider writes the receipt and job state in one database transaction.
  if (eligible)
    await localSender(c).send(job.id, {
      ...(job.audience === "customer" && job.sender
        ? { from: job.sender }
        : {}),
      automatic: true,
      to: job.recipient,
      subject: "Support request #" + target.number,
      text:
        job.audience === "staff"
          ? staffText(job.kind, job.ticket_id)
          : copy[job.kind as Kind] + " Reference #" + target.number + ".",
      parents: [],
    });
  await c.query(
    "UPDATE notification_outbox SET state=$3 WHERE workspace_id=$1 AND id=$2",
    [w, job.id, state],
  );
  await audit(c, job.id, w, null, "notification." + state, job.id);
  return { id: job.id, state };
}
export const dispatchNotice = (db: Pool) => tx(db, (c) => next(c, null));
export function notifications(app: FastifyInstance, db: Pool) {
  staffAlerts(app, db);
  const path = "/v1/admin/notifications";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]);
    return (
      await db.query(
        `SELECT customer_updates AS enabled,
 (SELECT count(*)::int FROM notification_outbox WHERE workspace_id=$1 AND state='queued') queued,
 (SELECT count(*)::int FROM notification_outbox WHERE workspace_id=$1 AND state='accepted') accepted
 FROM workspaces WHERE id=$1`,
        [user.workspace_id],
      )
    ).rows[0];
  });
  app.post(path, async (req) => {
    const input = z
      .union([
        z.strictObject({ enabled: z.boolean() }),
        z.strictObject({ dispatch: z.literal(true) }),
      ])
      .parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "notification.control",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        if ("dispatch" in input) {
          let processed = 0;
          while (processed < 25 && (await next(c, w))) processed++;
          return { processed };
        }
        await c.query("UPDATE workspaces SET customer_updates=$2 WHERE id=$1", [
          w,
          input.enabled,
        ]);
        if (!input.enabled)
          await c.query(
            "UPDATE notification_outbox SET state='suppressed' WHERE workspace_id=$1 AND audience='customer' AND state='queued'",
            [w],
          );
        await audit(
          c,
          trace,
          w,
          user.id,
          input.enabled ? "notification.enabled" : "notification.disabled",
          w,
        );
        return { enabled: input.enabled };
      },
    );
  });
}
