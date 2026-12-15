import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { actor, type Actor } from "./identity.ts";
import { casePair, relatedNumber } from "./case-links.ts";
import { tx } from "./database.ts";
import { ticketId, type Ticket } from "./lifecycle.ts";
import { Problem } from "./http.ts";

export const previewInput = z.strictObject({
  number: relatedNumber,
  version: z.number().int().positive(),
  other_version: z.number().int().positive().optional(),
});
async function describe(c: PoolClient, ticket: Ticket) {
  const {
    id,
    workspace_id: w,
    number,
    version,
    subject,
    status,
    source,
  } = ticket;
  const {
    rows: [facts],
  } = await c.query(
    `WITH conversation AS (
 SELECT id,visibility FROM messages WHERE workspace_id=$1 AND ticket_id=$2
 ), files AS (
 SELECT m.visibility FROM conversation m JOIN private_objects f ON f.workspace_id=$1 AND f.message_id=m.id
 UNION ALL SELECT m.visibility FROM conversation m JOIN screenshots f ON f.workspace_id=$1 AND f.message_id=m.id
 ), audience AS (
 SELECT p.address FROM mail_participants p JOIN conversation m ON m.id=p.message_id WHERE p.workspace_id=$1
 UNION SELECT payload->>'to' FROM mail_outbox WHERE workspace_id=$1 AND ticket_id=$2 AND copy_index>0
 ), timers AS (
 SELECT kind,due_at,CASE WHEN paused_at IS NULL THEN 'active' ELSE 'paused' END AS state FROM open_deadlines WHERE workspace_id=$1 AND ticket_id=$2
 UNION ALL SELECT kind,due_at,state FROM delayed_actions WHERE workspace_id=$1 AND ticket_id=$2 AND state IN ('waiting','leased')
 UNION ALL SELECT 'survey',expires_at,'active' FROM surveys WHERE workspace_id=$1 AND ticket_id=$2 AND answered_at IS NULL AND invalidated_at IS NULL AND expires_at>now()
 ), outstanding AS (
 SELECT 'email' AS channel,state FROM mail_outbox WHERE workspace_id=$1 AND ticket_id=$2 AND state NOT IN ('accepted','suppressed')
 UNION ALL SELECT 'notice',o.state FROM notification_outbox o JOIN notification_events e ON (o.workspace_id,o.event_id)=(e.workspace_id,e.id)
 WHERE e.workspace_id=$1 AND e.ticket_id=$2 AND o.state='queued'
 UNION ALL SELECT 'messaging',o.state FROM messaging_outbox o JOIN conversation m ON m.id=o.message_id WHERE o.workspace_id=$1 AND o.state='queued'
 UNION ALL SELECT 'connector',state FROM connector_jobs WHERE workspace_id=$1 AND ticket_id=$2 AND state IN ('queued','leased','review')
 UNION ALL SELECT 'tracker',state FROM tracker_links WHERE workspace_id=$1 AND ticket_id=$2 AND state IN ('queued','sending','uncertain','checking')
 UNION ALL SELECT 'engineering',state FROM escalations WHERE workspace_id=$1 AND ticket_id=$2 AND state IN ('queued','sending','uncertain')
 UNION ALL SELECT 'proposal',state FROM service_commands WHERE workspace_id=$1 AND ticket_id=$2 AND state='pending'
 UNION ALL SELECT 'subscription',d.state FROM change_deliveries d JOIN service_changes x ON d.change_id=x.event_id AND d.workspace_id=x.workspace_id
 WHERE x.workspace_id=$1 AND x.kind='tickets' AND x.resource_id=$2 AND d.state IN ('queued','review')
 )
 SELECT m.name AS requester,coalesce(m.channel_address,m.email) AS address,g.name AS team,a.name AS owner,co.name AS company,
 ARRAY(SELECT address FROM audience WHERE address IS NOT NULL ORDER BY address) AS copies,
 (SELECT count(*)::int FROM files WHERE visibility='public') AS shared_files,
 (SELECT count(*)::int FROM files WHERE visibility='private') AS private_files,
 coalesce((SELECT json_agg(timers ORDER BY kind,due_at,state) FROM timers),'[]') AS timers,
 coalesce((SELECT json_agg(x ORDER BY channel,state) FROM (SELECT channel,state,count(*) AS total FROM outstanding GROUP BY channel,state) x),'[]') AS deliveries
 FROM tickets t JOIN members m ON (m.workspace_id,m.id)=(t.workspace_id,t.requester_id)
 LEFT JOIN support_groups g ON (g.workspace_id,g.id)=(t.workspace_id,t.group_id)
 LEFT JOIN members a ON (a.workspace_id,a.id)=(t.workspace_id,t.assignee_id)
 LEFT JOIN companies co ON (co.workspace_id,co.id)=(t.workspace_id,t.company_id)
 WHERE t.workspace_id=$1 AND t.id=$2`,
    [w, id],
  );
  return { id, number, subject, status, version, source, ...facts };
}
export async function inspectMerge(
  c: PoolClient,
  user: Actor,
  pair: Awaited<ReturnType<typeof casePair>>,
  input: z.infer<typeof previewInput>,
) {
  const { source: a, target: b } = pair;
  if (
    input.version !== a.version ||
    (input.other_version !== undefined && input.other_version !== b.version)
  )
    throw new Problem(409, "Ticket version changed. Refresh both requests.");
  const duplicate = await describe(c, a),
    survivor = await describe(c, b);
  const blockers: string[] = [];
  if (
    (
      await c.query(
        "SELECT 1 FROM case_merges WHERE workspace_id=$1 AND survivor_id=$2 LIMIT 1",
        [user.workspace_id, a.id],
      )
    ).rowCount
  )
    blockers.push(
      "This ticket already receives merged replies. Keep it as the survivor.",
    );
  if (a.requester_id !== b.requester_id)
    blockers.push(
      "Requesters differ. A merge would change who can read replies.",
    );
  if (a.company_id !== b.company_id) blockers.push("Companies differ.");
  if (a.assignee_id !== b.assignee_id || a.group_id !== b.group_id)
    blockers.push("Owners or teams differ. Review assignment first.");
  if (a.status === "closed" || b.status === "closed")
    blockers.push("Closed requests are read-only.");
  if (
    a.source !== b.source ||
    a.mailbox !== b.mailbox ||
    !["portal", "email"].includes(a.source)
  )
    blockers.push(
      "Use two portal requests or two email requests from the same mailbox.",
    );
  if (JSON.stringify(duplicate.copies) !== JSON.stringify(survivor.copies))
    blockers.push(
      "Additional participants differ. Keep the audiences separate.",
    );
  for (const item of [duplicate, survivor])
    if (item.deliveries.length)
      blockers.push(
        "Resolve outstanding deliveries or proposals on #" +
          item.number +
          " first.",
      );
  const review = { duplicate, survivor, blockers };
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([user.workspace_id, user.id, review]))
    .digest("hex");
  return { ...review, fingerprint };
}
export function previewRoutes(app: FastifyInstance, db: Pool) {
  app.post("/v1/agent/tickets/:id/merge-preview", async (req) =>
    tx(db, async (c) => {
      await c.query(
        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",
      );
      const user = await actor(c, req, ["admin", "agent"]);
      const input = previewInput.parse(req.body);
      const pair = await casePair(
        c,
        user,
        ticketId(req.params),
        input.number,
        "none",
      );
      return inspectMerge(c, user, pair, input);
    }),
  );
}
