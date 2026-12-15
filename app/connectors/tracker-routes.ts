import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { issueKey } from "./tracker.ts";
import { command } from "../commands.ts";
import { locked, ticketId } from "../lifecycle.ts";
import { audit } from "../audit.ts";
import { Problem } from "../http.ts";

const request = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("preview"),
    summary: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .regex(/^[^\r\n\x00]*$/),
    key: issueKey.nullable(),
  }),
  z.strictObject({ action: z.literal("confirm"), review: z.uuid() }),
  z.strictObject({ action: z.literal("check") }),
]);
export function trackerRoutes(app: FastifyInstance, db: Pool) {
  app.post("/v1/agent/tickets/:id/tracker", async (req) => {
    const id = ticketId(req.params),
      input = request.parse(req.body);
    return command(
      db,
      req,
      ["admin", "agent"],
      "tracker." + id,
      input,
      async (ctx) => {
        const { c, user, trace } = ctx,
          w = user.workspace_id,
          t = await locked(ctx, id);
        if (
          !(
            await c.query(
              "SELECT 1 FROM connector_destinations WHERE workspace_id=$1 AND destination='jira' AND state='active' FOR SHARE",
              [w],
            )
          ).rowCount
        )
          throw new Problem(409, "Enable the local tracker first.");
        const {
          rows: [old],
        } = await c.query(
          "SELECT * FROM tracker_links WHERE workspace_id=$1 AND ticket_id=$2 FOR UPDATE",
          [w, id],
        );
        if (input.action === "check") {
          if (old?.state !== "uncertain")
            throw new Problem(409, "Refresh to see the latest result.");
          await c.query(
            "UPDATE tracker_links SET state='checking',updated_at=clock_timestamp() WHERE workspace_id=$1 AND ticket_id=$2",
            [w, id],
          );
          await audit(c, trace, w, user.id, "tracker.checking", id);
          return { state: "checking" };
        }
        if (
          t.status === "closed" ||
          (old && !["absent", "denied"].includes(old.state))
        )
          throw new Problem(
            409,
            "Review the current ticket and tracker status first.",
          );
        if (input.action === "preview") {
          const {
            rows: [review],
          } = await c.query(
            `INSERT INTO tracker_reviews(workspace_id,ticket_id,version,actor_id,summary,requested_key)
 VALUES($1,$2,$3,$4,$5,$6) RETURNING id,summary,requested_key AS key`,
            [w, id, t.version, user.id, input.summary, input.key],
          );
          return review;
        }
        const approved = await c.query(
          `SELECT 1 FROM tracker_reviews WHERE workspace_id=$1 AND ticket_id=$2 AND version=$3
 AND actor_id=$4 AND id=$5 AND expires_at>now()`,
          [w, id, t.version, user.id, input.review],
        );
        if (!approved.rowCount || old?.review_id === input.review)
          throw new Problem(409, "Review the hand-off again.");
        await c.query(
          `INSERT INTO tracker_links(workspace_id,ticket_id,review_id,state) VALUES($1,$2,$3,'queued')
 ON CONFLICT(workspace_id,ticket_id) DO UPDATE SET review_id=excluded.review_id,state='queued',updated_at=clock_timestamp()`,
          [w, id, input.review],
        );
        await audit(c, trace, w, user.id, "tracker.queued", id);
        return { state: "queued" };
      },
    );
  });
}
export const trackerView = `EXISTS(SELECT 1 FROM connector_destinations d WHERE d.workspace_id=t.workspace_id AND d.destination='jira' AND d.state='active') AS tracker_enabled,
 (SELECT json_build_object('state',l.state,'key',l.issue_key,'summary',r.summary) FROM tracker_links l JOIN tracker_reviews r ON (r.workspace_id,r.id)=(l.workspace_id,l.review_id)
 WHERE l.workspace_id=t.workspace_id AND l.ticket_id=t.id) AS tracker`;
