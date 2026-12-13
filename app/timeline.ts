import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { actor } from "./identity.ts";
import { ticketId } from "./lifecycle.ts";
import { missing } from "./http.ts";

// Filter before projecting. Private activity must not alter any customer-facing fields.
export function timelines(app: FastifyInstance, db: Pool) {
  app.get("/v1/me/tickets/:id", async (req) => {
    const user = await actor(db, req, ["requester"]);
    const {
      rows: [ticket],
    } = await db.query(
      `SELECT t.id,t.number,t.subject,t.status,t.created_at,t.follows_id,
   (SELECT json_agg(json_build_object('id',m.id,'body',m.body,'created_at',m.created_at,
      'by',CASE WHEN m.author_id=t.requester_id THEN 'You' ELSE 'Support' END) ORDER BY m.seq)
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
      `SELECT t.*,r.name AS requester,r.email AS email,a.name AS assignee,
   (SELECT json_agg(json_build_object('id',m.id,'by',author.name,'body',m.body,'created_at',m.created_at,
     'visibility',m.visibility,'author_id',m.author_id) ORDER BY m.seq)
    FROM messages m JOIN members author ON (author.workspace_id,author.id)=(m.workspace_id,m.author_id)
    WHERE m.workspace_id=t.workspace_id AND m.ticket_id=t.id) AS messages
   FROM tickets t JOIN members r ON (r.workspace_id,r.id)=(t.workspace_id,t.requester_id)
   LEFT JOIN members a ON (a.workspace_id,a.id)=(t.workspace_id,t.assignee_id)
   WHERE t.workspace_id=$1 AND t.id=$2`,
      [user.workspace_id, ticketId(req.params)],
    );
    return ticket ?? missing();
  });
}
