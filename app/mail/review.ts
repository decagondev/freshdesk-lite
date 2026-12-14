import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "../identity.ts";
import { command } from "../commands.ts";
import { audit } from "../audit.ts";
import { missing, Problem } from "../http.ts";
import { routeMail } from "./threading.ts";

const decision = z
  .object({
    action: z.enum(["new", "match", "dismiss"]),
    reference: z.number().int().positive().max(2147483647).optional(),
    reason: z.string().trim().min(1).max(300),
  })
  .strict()
  .refine((v) => (v.action === "match") === (v.reference !== undefined));

export function mailReview(app: FastifyInstance, db: Pool) {
  app.get("/v1/admin/mail", async (req) => {
    const { workspace_id: w } = await actor(db, req, ["admin"]);
    const {
      rows: [overview],
    } = await db.query(
      `SELECT mail_paused AS paused,mail_route AS routing,
   (SELECT count(*)::int FROM mail_suppression WHERE workspace_id=$1) AS suppressed,
   (SELECT count(*)::int FROM mail_outbox WHERE workspace_id=$1 AND state='uncertain') AS uncertain,
   (SELECT count(*)::int FROM inbound_mail WHERE workspace_id=$1 AND state='held') AS held,
   (SELECT coalesce(sum(attempts),0)::int FROM inbound_mail WHERE workspace_id=$1 AND reason='fetch_failed') +
   (SELECT coalesce(sum(attempts),0)::int FROM mail_outbox WHERE workspace_id=$1 AND state='uncertain') AS failures,
   (SELECT coalesce(max(extract(epoch FROM now()-queued)),0)::int FROM (
    SELECT created_at AS queued FROM mail_outbox WHERE workspace_id=$1 AND state IN ('queued','uncertain')
    UNION ALL SELECT received_at FROM inbound_mail WHERE workspace_id=$1 AND state IN ('queued','ready')) q) AS age
   FROM workspaces WHERE id=$1`,
      [w],
    );
    const { rows: items } = await db.query(
      `SELECT id,mailbox,reason,received_at,content->>'address' AS sender,
   content->>'subject' AS subject,content->>'text' AS body FROM inbound_mail WHERE workspace_id=$1 AND state='held'
   ORDER BY received_at,id LIMIT 25`,
      [w],
    );
    return { ...overview, items };
  });
  app.post("/v1/admin/mail/control", async (req) => {
    const input = z
      .object({ setting: z.enum(["paused", "routing"]), enabled: z.boolean() })
      .strict()
      .parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "mail.control",
      input,
      async ({ c, user, trace }) => {
        const flag = input.setting === "paused" ? "mail_paused" : "mail_route";
        await c.query("UPDATE workspaces SET " + flag + "=$1 WHERE id=$2", [
          input.enabled,
          user.workspace_id,
        ]);
        const event =
          input.setting === "paused"
            ? input.enabled
              ? "paused"
              : "resumed"
            : input.enabled
              ? "route_enabled"
              : "route_disabled";
        await audit(
          c,
          trace,
          user.workspace_id,
          user.id,
          "mail." + event,
          user.workspace_id,
        );
        return { event };
      },
    );
  });
  app.post("/v1/admin/mail/:id/review", async (req) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const input = decision.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "mail.review:" + id,
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        const {
          rows: [row],
        } = await c.query(
          "SELECT * FROM inbound_mail WHERE workspace_id=$1 AND id=$2 FOR UPDATE",
          [w, id],
        );
        if (!row) missing();
        if (row.state !== "held")
          throw new Problem(409, "Already reviewed. Refresh the queue.");
        let ticketId = null;
        if (input.action !== "dismiss") {
          if (!row.content?.address || row.reason !== "uncertain_thread")
            throw new Problem(
              409,
              "This message requires verification outside the queue.",
            );
          const outcome = await routeMail(
            c,
            row,
            trace,
            input.reference ?? "new",
          );
          if (outcome.state !== "processed")
            throw new Problem(
              409,
              "Cannot confirm this request for the verified sender and mailbox.",
            );
          ticketId = outcome.ticketId;
        }
        await c.query(
          "UPDATE inbound_mail SET state=$2,ticket_id=$3 WHERE id=$1",
          [id, ticketId ? "processed" : "ignored", ticketId],
        );
        await c.query(
          "INSERT INTO mail_reviews(mail_id,workspace_id,reviewer,reason,action) VALUES($1,$2,$3,$4,$5)",
          [id, w, user.id, input.reason, input.action],
        );
        await audit(c, trace, w, user.id, "mail.review_" + input.action, id);
        return { ticketId };
      },
    );
  });
}
