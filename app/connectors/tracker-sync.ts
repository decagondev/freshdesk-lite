import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { audit } from "../audit.ts";
import { command } from "../commands.ts";
import { locked, setProperties, ticketId } from "../lifecycle.ts";
import { postMessage } from "../tickets.ts";
import { Problem } from "../http.ts";
import {
  mapping,
  currentStatus,
  checkPosition,
  update,
  receiveTracker,
  excerpt,
} from "./tracker-events.ts";

const base = { version: z.number().int().positive() };
const input = z.discriminatedUnion("action", [
  z.strictObject({
    ...base,
    action: z.literal("toggle"),
    enabled: z.boolean(),
  }),
  z.strictObject({
    ...base,
    action: z.enum(["pull", "push"]),
    sequence: z.number().int().nonnegative(),
  }),
  z.strictObject({
    ...base,
    action: z.literal("preview"),
    direction: z.enum(["to_note", "to_tracker"]),
    selected: z.uuid(),
    excerpt,
  }),
  z.strictObject({ ...base, action: z.literal("share"), review: z.uuid() }),
]);

// Only shareable tracker-origin comments can be selected. Imported notes cannot be echoed.
export const syncView = `(SELECT json_build_object('enabled',l.sync_enabled,
 'latest',CASE WHEN l.sync_enabled THEN (SELECT json_build_object('sequence',e.sequence,'status',e.status,'origin',e.origin,
 'applied',EXISTS(SELECT 1 FROM tracker_receipts r WHERE r.workspace_id=l.workspace_id AND r.ticket_id=t.id AND r.event_id=e.event_id))
 FROM tracker_events e WHERE e.workspace_id=t.workspace_id AND e.issue_key=l.issue_key AND e.sequence IS NOT NULL ORDER BY sequence DESC LIMIT 1) END,
 'comments',CASE WHEN l.sync_enabled THEN (SELECT json_agg(x) FROM (
 SELECT e.event_id AS id,e.comment FROM tracker_events e WHERE e.workspace_id=t.workspace_id AND e.issue_key=l.issue_key AND e.origin='tracker'
 AND e.comment IS NOT NULL AND NOT EXISTS(SELECT 1 FROM tracker_receipts r WHERE r.workspace_id=t.workspace_id AND r.ticket_id=t.id AND r.event_id=e.event_id)
 ORDER BY e.created_at DESC,e.event_id LIMIT 25) x) END,
 'used',ARRAY(SELECT r.message_id FROM tracker_receipts r WHERE r.workspace_id=t.workspace_id AND r.ticket_id=t.id AND r.message_id IS NOT NULL))
 FROM tracker_links l JOIN connector_destinations d ON d.workspace_id=l.workspace_id AND d.destination='jira' AND d.state='active'
 WHERE l.workspace_id=t.workspace_id AND l.ticket_id=t.id AND l.state='linked') AS sync`;

export function syncRoutes(app: FastifyInstance, db: Pool) {
  app.post("/v1/admin/tracker-events", async (req) => {
    const event = update.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "tracker.receive",
      event,
      async ({ c, user }) => ({
        state: await receiveTracker(c, user.workspace_id, event),
      }),
    );
  });
  app.post("/v1/agent/tickets/:id/tracker-sync", async (req) => {
    const id = ticketId(req.params),
      body = input.parse(req.body);
    return command(
      db,
      req,
      ["admin", "agent"],
      "tracker.sync:" + id,
      body,
      async (ctx) => {
        const { c, user, trace } = ctx,
          w = user.workspace_id;
        const ticket = await locked(ctx, id, body.version);
        const {
          rows: [link],
        } = await c.query(
          `SELECT l.issue_key,l.sync_enabled FROM tracker_links l
 JOIN connector_destinations d ON d.workspace_id=l.workspace_id AND d.destination='jira' AND d.state='active'
 JOIN simulated_tracker s ON (s.workspace_id,s.issue_key)=(l.workspace_id,l.issue_key)
 WHERE l.workspace_id=$1 AND l.ticket_id=$2 AND l.state='linked' FOR UPDATE OF l,s FOR SHARE OF d`,
          [w, id],
        );
        if (!link || ticket.status === "closed")
          throw new Problem(409, "Active ticket and tracker link required.");
        if (body.action === "toggle") {
          await c.query(
            "UPDATE tracker_links SET sync_enabled=$3 WHERE workspace_id=$1 AND ticket_id=$2",
            [w, id, body.enabled],
          );
          await audit(
            c,
            trace,
            w,
            user.id,
            body.enabled ? "tracker.resumed" : "tracker.paused",
            id,
          );
          return { enabled: body.enabled };
        }
        if (!link.sync_enabled)
          throw new Problem(409, "Engineering sync is paused.");
        const key = link.issue_key;
        let event: string = randomUUID(),
          message: string | null = null;
        if ("sequence" in body) {
          const current = await currentStatus(c, w, key);
          checkPosition(current, body.sequence);
          if (body.action === "pull") {
            if (!current || current.origin !== "tracker")
              throw new Problem(409, "No new tracker status.");
            event = current.event_id;
            const target = mapping[current.status];
            if (
              (
                await c.query(
                  "SELECT 1 FROM tracker_receipts WHERE workspace_id=$1 AND ticket_id=$2 AND event_id=$3",
                  [w, id, event],
                )
              ).rowCount
            )
              throw new Problem(409, "Already applied.");
            if (target !== ticket.status)
              await setProperties(ctx, ticket, { status: target });
          } else {
            const status = Object.entries(mapping).find(
              ([, v]) => v === ticket.status,
            )?.[0];
            if (!status || current?.status === status)
              throw new Problem(409, "No status change to send.");
            await c.query(
              "INSERT INTO tracker_events(workspace_id,issue_key,event_id,origin,sequence,status) VALUES($1,$2,$3,'desk',$4,$5)",
              [w, key, event, body.sequence + 1, status],
            );
          }
        } else {
          const review =
            body.action === "preview"
              ? body
              : (
                  await c.query(
                    "SELECT * FROM tracker_comment_reviews WHERE workspace_id=$1 AND ticket_id=$2 AND actor_id=$3 AND version=$4 AND id=$5 AND expires_at>now()",
                    [w, id, user.id, ticket.version, body.review],
                  )
                ).rows[0];
          if (!review) throw new Problem(409, "Review this comment again.");
          const incoming = review.direction === "to_note";
          const allowed = await c.query(
            incoming
              ? `SELECT 1 FROM tracker_events e WHERE e.workspace_id=$1 AND e.issue_key=$2 AND e.event_id=$3 AND e.origin='tracker' AND e.comment IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM tracker_receipts r WHERE r.workspace_id=$1 AND r.event_id=$3 AND r.ticket_id=$4)`
              : `SELECT 1 FROM messages m WHERE m.workspace_id=$1 AND m.ticket_id=$2 AND m.id=$3 AND m.visibility='private'
 AND NOT EXISTS(SELECT 1 FROM tracker_receipts r WHERE r.workspace_id=$1 AND r.message_id=$3)`,
            incoming ? [w, key, review.selected, id] : [w, id, review.selected],
          );
          if (!allowed.rowCount)
            throw new Problem(409, "Comment unavailable or already shared.");
          if (body.action === "preview") {
            const {
              rows: [row],
            } = await c.query(
              `INSERT INTO tracker_comment_reviews(workspace_id,ticket_id,version,actor_id,selected,direction,excerpt)
 VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,direction,excerpt`,
              [
                w,
                id,
                ticket.version,
                user.id,
                body.selected,
                body.direction,
                body.excerpt,
              ],
            );
            return row;
          }
          if (incoming) {
            event = review.selected;
            const posted = await postMessage(
              ctx,
              id,
              review.excerpt,
              true,
              ticket.version,
            );
            if (!("message_id" in posted))
              throw new Problem(409, "Private note unavailable.");
            message = posted.message_id;
          } else {
            message = review.selected;
            await c.query(
              "INSERT INTO tracker_events(workspace_id,issue_key,event_id,origin,comment) VALUES($1,$2,$3,'desk',$4)",
              [w, key, event, review.excerpt],
            );
          }
        }
        await c.query(
          "INSERT INTO tracker_receipts(workspace_id,ticket_id,event_id,message_id,actor_id) VALUES($1,$2,$3,$4,$5)",
          [w, id, event, message, user.id],
        );
        await audit(c, trace, w, user.id, "tracker." + body.action, id);
        return { event };
      },
    );
  });
}
