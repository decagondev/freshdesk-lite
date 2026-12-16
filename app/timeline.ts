import { syncView } from "./connectors/tracker-sync.ts";
import { trackerView } from "./connectors/tracker-routes.ts";
import { mergeHistory } from "./merge.ts";
import { resolutionHistory, explainCycles } from "./deadlines/resolution.ts";
import { replyHistory } from "./deadlines/responses.ts";
import { pendingReplies } from "./integration/proposals.ts";
import { reminderFlag } from "./schedule/waiting.ts";
import { messageFiles } from "./files/access.ts";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { actor } from "./identity.ts";
import { ticketId, allowed, type Status } from "./lifecycle.ts";
import { publicAnswers, publicForm } from "./public-form.ts";
import { staffParticipants } from "./mail/participants.ts";
import { ticketTags } from "./tags.ts";
import { staffForm } from "./answers.ts";
import { caseHistory } from "./case-history.ts";
import { eligibility } from "./messaging.ts";
import { missing } from "./http.ts";

// Filter before projecting. Private activity must not alter any customer-facing fields.
export function timelines(app: FastifyInstance, db: Pool) {
  caseHistory(app, db);
  app.get("/v1/me/form", async (req) =>
    publicForm(db, (await actor(db, req, ["requester"])).workspace_id),
  );
  app.get("/v1/me/tickets", async (req) => {
    const user = await actor(db, req, ["requester"]);
    const { before } = z
      .object({
        before: z
          .string()
          .regex(/^[1-9]\d{0,9}$/)
          .optional(),
      })
      .strict()
      .parse(req.query);
    const { rows } = await db.query(
      `SELECT id,number,subject,status,created_at FROM tickets
      WHERE workspace_id=$1 AND requester_id=$2 AND ($3::bigint IS NULL OR number<$3)
      ORDER BY number DESC LIMIT 26`,
      [user.workspace_id, user.id, before ?? null],
    );
    return {
      tickets: rows.slice(0, 25),
      next: rows.length > 25 ? rows[24].number : null,
    };
  });
  app.get("/v1/me/tickets/:id", async (req) => {
    const user = await actor(db, req, ["requester"]);
    const {
      rows: [ticket],
    } = await db.query(
      `SELECT t.id,t.number,t.subject,t.status,t.created_at,t.follows_id,${mergeHistory(false)},${publicAnswers},
   (SELECT json_agg(json_build_object('status',c.after_values->>'status','created_at',c.recorded_at,
      'after',(SELECT prior.id FROM messages prior WHERE prior.workspace_id=t.workspace_id
        AND prior.ticket_id=t.id AND prior.visibility='public' AND prior.seq<c.version
        ORDER BY prior.seq DESC LIMIT 1)) ORDER BY c.version)
    FROM ticket_changes c WHERE c.workspace_id=t.workspace_id AND c.ticket_id=t.id
    AND c.before_values->>'status' IS DISTINCT FROM c.after_values->>'status') AS activity,
   (SELECT json_agg(json_build_object('id',m.id,'body',m.body,'created_at',m.created_at,
      'documents',${messageFiles},'attachment',m.attachment_status,'by',CASE WHEN m.author_id=t.requester_id THEN 'You' ELSE 'Support' END) ORDER BY m.seq)
    FROM messages m WHERE m.workspace_id=t.workspace_id AND m.ticket_id=t.id AND m.visibility='public') AS messages
    FROM tickets t WHERE t.workspace_id=$1 AND t.id=$2 AND t.requester_id=$3`,
      [user.workspace_id, ticketId(req.params), user.id],
    );
    return ticket ?? missing();
  });
  app.get("/v1/agent/tickets/:id", async (req) => {
    const user = await actor(db, req, ["admin", "agent"]);
    const {
      rows: [ticket],
    } = await db.query(
      `SELECT t.*, ${syncView},${trackerView},${mergeHistory(true)}, ${resolutionHistory},${replyHistory},${pendingReplies},${reminderFlag}, (SELECT prior.id FROM tickets prior WHERE prior.workspace_id=t.workspace_id AND prior.id=t.follows_id AND staff_can_read(prior.workspace_id,$3,prior.group_id,prior.assignee_id)) AS visible_parent,${ticketTags},${staffForm},(SELECT presence_enabled FROM workspaces WHERE id=t.workspace_id) AS presence_enabled,(SELECT presets_enabled FROM workspaces WHERE id=t.workspace_id) AS presets_enabled,(SELECT classification_enabled FROM workspaces WHERE id=t.workspace_id) AS classification_enabled,(SELECT draft_daily_limit>0 FROM workspaces WHERE id=t.workspace_id) AS assistance,r.name AS requester,CASE WHEN t.source='phone' THEN 'Unlinked phone request' ELSE coalesce(r.channel_address,r.email) END AS email,a.name AS assignee,
   (SELECT json_build_object('id',k.id,'name',k.name,'active',k.active) FROM ticket_types k WHERE k.workspace_id=t.workspace_id AND k.id=t.type_id) AS ticket_type,
   (SELECT json_agg(json_build_object('id',d.id,'state',d.state,'label',d.label,'active',d.active) ORDER BY lower(d.label))
    FROM desk_statuses d WHERE d.workspace_id=t.workspace_id AND (d.active OR d.id=t.status_id)) AS statuses,
   (SELECT json_build_object('id',p.id,'name',p.name) FROM contacts p WHERE (p.workspace_id,p.author_id)=(t.workspace_id,t.requester_id)) AS contact,
   (SELECT json_agg(json_build_object('id',g.id,'name',g.name,'active',g.active,
     'members',ARRAY(SELECT member_id FROM group_members gm WHERE gm.workspace_id=g.workspace_id AND gm.group_id=g.id))
     ORDER BY lower(g.name),g.id) FROM support_groups g WHERE g.workspace_id=t.workspace_id AND (g.active OR g.id=t.group_id)) AS groups,
   (SELECT json_agg(json_build_object('id',co.id,'name',co.name) ORDER BY lower(co.name),co.id) FROM companies co WHERE co.workspace_id=t.workspace_id) AS companies,
   EXISTS(SELECT 1 FROM connector_destinations d WHERE d.workspace_id=t.workspace_id AND d.destination='github' AND d.state='active') AS engineering,
   (SELECT json_build_object('state',e.state,'url',e.issue_url,'at',e.updated_at)
    FROM escalations e WHERE (e.workspace_id,e.ticket_id)=(t.workspace_id,t.id)) AS escalation,
   (SELECT jsonb_build_object('version',coalesce(d.version,0),'position',d.position,'reason',d.reason,
     'name',v.rules->(d.position-1)->>'name','priority',d.priority,'assignee',s.name,'assignee_id',d.assignee_id)||CASE WHEN d.specialist IS NOT NULL THEN jsonb_build_object('specialist',
     CASE WHEN EXISTS(SELECT 1 FROM ticket_fields rf WHERE rf.workspace_id=d.workspace_id AND rf.definition->>'visibility'='hidden'
       AND rf.id::text IN (v.rules->(d.position-1)->'specialist'->'product'->>'field',v.rules->(d.position-1)->'specialist'->'module'->>'field'))
       THEN d.specialist-'product'-'module' ELSE d.specialist END) ELSE '{}'::jsonb END
    FROM routing_decisions d LEFT JOIN routing_versions v ON (v.workspace_id,v.version)=(d.workspace_id,d.version)
    LEFT JOIN members s ON (s.workspace_id,s.id)=(d.workspace_id,d.assignee_id)
    WHERE (d.workspace_id,d.ticket_id)=(t.workspace_id,t.id)) AS routing,
   (SELECT json_build_object('sender',b.sender,'active',b.active) FROM mailboxes b WHERE b.workspace_id=t.workspace_id AND b.address=t.mailbox) AS reply_identity,
   (SELECT reason FROM mail_suppression s WHERE s.workspace_id=t.workspace_id AND t.source='email' AND s.recipient=r.channel_address) AS suppressed,
   (SELECT json_agg(json_build_object('id',m.id,'name',m.name) ORDER BY m.name,m.id)
    FROM members m WHERE m.workspace_id=t.workspace_id AND m.active AND m.role IN ('admin','agent')) AS staff,
   (SELECT json_agg(json_build_object('by',u.name,'created_at',c.recorded_at,'before',c.before_values,
     'values',c.after_values,'oldOwner',o.name,'owner',n.name) ORDER BY c.version)
    FROM ticket_changes c JOIN members u ON (u.workspace_id,u.id)=(c.workspace_id,c.actor_id)
    LEFT JOIN members o ON (o.workspace_id,o.id)=(c.workspace_id,(c.before_values->>'assignee_id')::uuid)
    LEFT JOIN members n ON (n.workspace_id,n.id)=(c.workspace_id,(c.after_values->>'assignee_id')::uuid)
    WHERE c.workspace_id=t.workspace_id AND c.ticket_id=t.id) AS changes,
   (SELECT json_agg(json_build_object('id',m.id,'by',author.name,'body',m.body,'created_at',m.created_at,
     'documents',${messageFiles},'attachment',m.attachment_status,'visibility',m.visibility,'participants',${staffParticipants},'author_id',m.author_id,'call', (SELECT json_build_object('callback',e.callback_at,'completed',e.completed_at,'confirmed',e.confirmed)
 FROM call_entries e WHERE (e.workspace_id,e.message_id)=(m.workspace_id,m.id)), 'messaging',mo.state,'delivery',o.state,'copies',(SELECT json_agg(json_build_object('address',job.payload->>'to','state',job.state) ORDER BY job.copy_index) FROM mail_outbox job WHERE (job.workspace_id,job.message_id)=(m.workspace_id,m.id) AND job.copy_index>0),'feedback',(SELECT json_agg(json_build_object('outcome',f.outcome,'at',f.received_at) ORDER BY f.received_at,f.event_id) FROM mail_feedback f WHERE f.job_id=o.id)) ORDER BY m.seq)
    FROM messages m JOIN members author ON (author.workspace_id,author.id)=(m.workspace_id,m.author_id)
    LEFT JOIN messaging_outbox mo ON (mo.workspace_id,mo.message_id)=(m.workspace_id,m.id)
    LEFT JOIN mail_outbox o ON o.copy_index=0 AND (o.workspace_id,o.message_id)=(m.workspace_id,m.id)
    WHERE m.workspace_id=t.workspace_id AND m.ticket_id=t.id) AS messages
   FROM tickets t JOIN members r ON (r.workspace_id,r.id)=(t.workspace_id,t.requester_id)
   LEFT JOIN members a ON (a.workspace_id,a.id)=(t.workspace_id,t.assignee_id)
   WHERE t.workspace_id=$1 AND t.id=$2 AND staff_can_read(t.workspace_id,$3,t.group_id,t.assignee_id)`,
      [user.workspace_id, ticketId(req.params), user.id],
    );
    if (!ticket) missing();
    ticket.cycles = explainCycles(ticket.cycles, new Date());
    ticket.follows_id = ticket.visible_parent;
    delete ticket.visible_parent;
    if (user.staff_scope !== "workspace") ticket.contact = null;
    if (ticket.source === "messaging")
      ticket.messaging = await eligibility(
        db,
        user.workspace_id,
        ticket.requester_id,
      );
    return {
      ...ticket,
      transitions: allowed[ticket.status as Status],
      links_enabled: app.hasRoute({
        method: "POST",
        url: "/v1/agent/tickets/:id/links",
      }),
      merges_enabled: app.hasRoute({
        method: "POST",
        url: "/v1/agent/tickets/:id/merge",
      }),
    };
  });
}
