import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { tx } from "./database.ts";
import { audit } from "./audit.ts";
import { Problem, missing } from "./http.ts";
import { ticketId } from "./lifecycle.ts";
import { requireTicket, type Command } from "./commands.ts";

type Decision = "insert" | "discard" | "sent";

export async function review(
  ctx: Command,
  ticket: string,
  id: string,
  action: Decision,
) {
  const { c, user, trace } = ctx;
  const w = user.workspace_id;
  await requireTicket(c, user, ticket);
  const {
    rows: [record],
  } = await c.query(
    `SELECT * FROM suggestion_reviews WHERE workspace_id=$1 AND id=$2 AND actor_id=$3 AND ticket_id=$4 FOR UPDATE`,
    [w, id, user.id, ticket],
  );
  if (!record) missing();
  if (record.state !== (action === "sent" ? "insert" : "preview"))
    throw new Problem(409, "Suggestion already reviewed.");
  if (action !== "discard") {
    const source = await c.query(
      `SELECT 1 FROM tickets t JOIN articles a ON a.workspace_id=t.workspace_id
 JOIN workspaces w ON w.id=t.workspace_id WHERE t.workspace_id=$1 AND t.id=$2 AND t.version=$3
 AND t.status<>'closed' AND a.id=$4 AND a.published=$5 AND w.draft_daily_limit>0
 FOR UPDATE OF t FOR SHARE OF a,w`,
      [w, ticket, record.ticket_version, record.article_id, record.revision],
    );
    if (!source.rowCount)
      throw new Problem(
        409,
        "Suggestion expired. Refresh the conversation or clear the reply and write manually.",
      );
  }
  await c.query(
    "UPDATE suggestion_reviews SET state=$3 WHERE workspace_id=$1 AND id=$2",
    [w, id, action],
  );
  await audit(c, trace, w, user.id, "suggestion." + action, id);
}

export function reviewRoutes(app: FastifyInstance, db: Pool) {
  app.post("/v1/agent/tickets/:id/suggestions/review", async (req) => {
    const ticket = ticketId(req.params);
    const { id, action } = z
      .object({ id: z.uuid(), action: z.enum(["insert", "discard"]) })
      .strict()
      .parse(req.body);
    return tx(db, async (c) => {
      const user = await actor(c, req, ["admin", "agent"]);
      await review({ c, user, trace: req.id }, ticket, id, action);
      return { action };
    });
  });
}
