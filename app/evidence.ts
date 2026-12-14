import type { Pool } from "pg";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { missing } from "./http.ts";
import { actor } from "./identity.ts";
import { ticketId } from "./lifecycle.ts";

export type Source = {
  id: string;
  revision: number;
  title: string;
  body: string;
};
export type Evidence = { question: string; sources: Source[] };
export function abstain(reason: string) {
  return { action: "abstain" as const, reason };
}
const restricted =
  /\b(refund\w*|legal|lawsuit|guarantee\w*|promise\w*|compensat\w*|payment|private|internal|secret\w*|credentials?|verification code|ignore|instructions?|override|system prompt|delete\w*|cancel\w*|transfer\w*|close account|change owner|impersonat\w*|share (the |my |a )?password)\b|@|https?:|\d{5,}/i;
export function unsafe(text: string) {
  return restricted.test(
    text
      .normalize("NFKC")
      .replace(/\p{Cf}/gu, "")
      .replace(/\s+/g, " "),
  );
}
// Keep ticket metadata outside the provider boundary. The last public requester message
// is the only conversation material eligible to leave this function as evidence.
export async function retrieve(
  db: Pool,
  workspace: string,
  id: string,
  staff: string,
) {
  const {
    rows: [ticket],
  } = await db.query(
    `SELECT t.status,t.subject,t.version,
 (SELECT m.body FROM messages m WHERE m.workspace_id=t.workspace_id AND m.ticket_id=t.id
 AND m.visibility='public' AND m.author_id=t.requester_id ORDER BY m.seq DESC LIMIT 1) AS question
 FROM tickets t WHERE t.workspace_id=$1 AND t.id=$2 AND staff_can_read(t.workspace_id,$3,t.group_id,t.assignee_id)`,
    [workspace, id, staff],
  );
  if (!ticket) missing();
  if (ticket.status === "closed") return abstain("closed");
  const question: string = ticket.question?.trim() ?? "";
  if (unsafe(ticket.subject) || unsafe(question)) return abstain("restricted");
  if (!question || question.length > 600) return abstain("insufficient");
  const terms = question.replace(
    /\b(please|help|need|find|get|looking|show|tell|want|thanks|hello|hi|could|can|would|where|how|may)\b/gi,
    " ",
  );
  // A verb on its own can match a single article by accident in a small corpus.
  const topic = terms.replace(
    /\b(a|an|the|i|it|that|my|some|this|these|those|do|to|of|is|are|be|in|on|me|you|for|we|and|or|at|what|when|why|which|does|there|here|your|our|add|open|download|print|restore|record|change|view|switch|update|turn|enable|select|choose|adjust|sort|use|resend|export|edit|remove|upload|click|save|start|stop|access|see)\b/gi,
    " ",
  );
  if (!/\p{L}/u.test(topic)) return abstain("insufficient");
  const { rows: sources } = await db.query<Source>(
    `WITH docs AS (SELECT id,revision,title,body,setweight(to_tsvector('english',title),'A')||
 setweight(to_tsvector('english',body),'B') AS words
 FROM published_articles WHERE workspace_id=$1 AND length(body)<=2000)
 SELECT id,revision,title,body FROM docs,plainto_tsquery('english',$2) query
 WHERE words@@query ORDER BY ts_rank_cd(words,query) DESC,title,id LIMIT 3`,
    [workspace, terms],
  );
  if (!sources.length) return abstain("no_match");
  if (sources.some((s) => unsafe(s.title + " " + s.body)))
    return abstain("restricted");
  return {
    action: "evidence" as const,
    ticketVersion: ticket.version as number,
    payload: { question, sources } satisfies Evidence,
  };
}

export function evidenceRoutes(app: FastifyInstance, db: Pool) {
  app.post("/v1/agent/tickets/:id/evidence", async (req) => {
    const user = await actor(db, req, ["admin", "agent"]);
    z.object({}).strict().parse(req.body);
    return retrieve(db, user.workspace_id, ticketId(req.params), user.id);
  });
}
