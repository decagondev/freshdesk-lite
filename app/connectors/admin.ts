import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "../identity.ts";
import { command } from "../commands.ts";
import { audit } from "../audit.ts";
import { Problem } from "../http.ts";
import { channels, slack } from "./slack.ts";
import { repository } from "./issues.ts";
import { approved } from "./events.ts";
export function connectors(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/connectors";
  app.get(path, async (req) => {
    const { workspace_id: w } = await actor(db, req, ["admin"]);
    const { rows: items } = await db.query(
      "SELECT destination,state,channel FROM connector_destinations WHERE workspace_id=$1",
      [w],
    );
    const { rows: jobs } = await db.query(
      `SELECT destination,channel,event_id,reference,state,attempts,replays,outcome,occurred_at FROM connector_jobs WHERE workspace_id=$1
 ORDER BY (state='review') DESC,occurred_at DESC,event_id LIMIT 100`,
      [w],
    );
    return {
      destinations: approved.options.map((destination) => ({
        destination,
        state:
          items.find((x) => x.destination === destination)?.state ?? "removed",
      })),
      repository,
      jira: items.some((x) => x.destination === "jira" && x.state === "active"),
      github: items.some(
        (x) => x.destination === "github" && x.state === "active",
      ),
      channels: channels.options,
      slack:
        items.find((x) => x.destination === slack && x.state === "active")
          ?.channel ?? null,
      jobs,
    };
  });
  app.post(path, async (req) => {
    const change = z
      .discriminatedUnion("action", [
        z.strictObject({
          action: z.literal("jira"),
          destination: z.literal("jira"),
          enabled: z.boolean(),
        }),
        z
          .object({
            action: z.literal("github"),
            destination: z.literal("github"),
            enabled: z.boolean(),
          })
          .strict(),
        z
          .object({
            action: z.literal("slack"),
            destination: z.literal(slack),
            channel: channels.nullable(),
          })
          .strict(),
        z
          .object({
            action: z.literal("reconcile"),
            destination: z.literal(slack),
            event_id: z.uuid(),
          })
          .strict(),
        z
          .object({
            action: z.enum(["enable", "pause", "remove"]),
            destination: approved,
          })
          .strict(),
        z
          .object({
            action: z.literal("replay"),
            destination: approved,
            event_id: z.uuid(),
          })
          .strict(),
      ])
      .parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "connector.configure",
      change,
      async ({ c, user, trace }) => {
        const w = user.workspace_id,
          params = [w, change.destination];
        await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [w]);
        const {
          rows: [current],
        } = await c.query(
          "SELECT state,channel FROM connector_destinations WHERE workspace_id=$1 AND destination=$2 FOR UPDATE",
          params,
        );
        if (change.action === "github" || change.action === "jira") {
          const state = change.enabled ? "active" : "removed";
          await c.query(
            `INSERT INTO connector_destinations(workspace_id,destination,state) VALUES($1,$2,$3)
 ON CONFLICT(workspace_id,destination) DO UPDATE SET state=excluded.state`,
            [...params, state],
          );
          if (change.action === "jira" && change.enabled)
            await c.query(
              "INSERT INTO simulated_tracker(workspace_id,issue_key,summary) VALUES($1,'ENG-1','Example engineering task') ON CONFLICT DO NOTHING",
              [w],
            );
          await audit(
            c,
            trace,
            w,
            user.id,
            (change.action === "jira" ? "tracker" : "issue") +
              (change.enabled ? ".enabled" : ".disabled"),
            w,
          );
          return { state };
        }
        if (change.action === "slack") {
          const state = change.channel ? "active" : "removed";
          if (current?.channel !== change.channel) {
            await c.query(
              "UPDATE connector_jobs SET state='cancelled',lease=NULL WHERE workspace_id=$1 AND destination=$2 AND state IN ('queued','leased','review')",
              params,
            );
          }
          await c.query(
            `INSERT INTO connector_destinations(workspace_id,destination,state,channel) VALUES($1,$2,$3,$4)
 ON CONFLICT(workspace_id,destination) DO UPDATE SET state=excluded.state,channel=excluded.channel`,
            [...params, state, change.channel],
          );
          await audit(
            c,
            trace,
            w,
            user.id,
            change.channel
              ? "connector.slack_enabled"
              : "connector.slack_disabled",
            w,
          );
          return { state };
        }
        if (change.action === "reconcile") {
          if (current?.state !== "active")
            throw new Problem(409, "Slack is off.");
          const {
            rows: [found],
          } = await c.query(
            "SELECT event_id FROM simulated_receipts WHERE workspace_id=$1 AND destination=$2 AND event_id=$3",
            [...params, change.event_id],
          );
          const state = found ? "delivered" : "queued";
          const changed = await c.query(
            `UPDATE connector_jobs SET state=$4,attempts=CASE WHEN $4='queued' THEN 0 ELSE attempts END,
 replays=replays+CASE WHEN $4='queued' THEN 1 ELSE 0 END,due=now(),outcome='reconciled'
 WHERE workspace_id=$1 AND destination=$2 AND event_id=$3 AND state='review'`,
            [...params, change.event_id, state],
          );
          if (!changed.rowCount)
            throw new Problem(409, "Refresh the review queue.");
          await audit(
            c,
            trace,
            w,
            user.id,
            "connector.reconciled",
            change.event_id,
          );
          return { state };
        }
        if (change.action === "replay") {
          if (current?.state !== "active")
            throw new Problem(409, "Enable this destination before replay.");
          const replay = await c.query(
            `UPDATE connector_jobs SET state='queued',attempts=0,replays=replays+1,due=now(),outcome=NULL
 WHERE workspace_id=$1 AND destination=$2 AND event_id=$3 AND state='review'`,
            [...params, change.event_id],
          );
          if (!replay.rowCount)
            throw new Problem(409, "Refresh the review queue.");
          await audit(
            c,
            trace,
            w,
            user.id,
            "connector.replay",
            change.event_id,
          );
          return { state: "queued" };
        }
        const state = { enable: "active", pause: "paused", remove: "removed" }[
          change.action
        ];
        if (change.action === "pause" && current?.state !== "active")
          throw new Problem(409, "Destination is not active.");
        await c.query(
          `INSERT INTO connector_destinations(workspace_id,destination,state) VALUES($1,$2,$3)
 ON CONFLICT(workspace_id,destination) DO UPDATE SET state=excluded.state`,
          [...params, state],
        );
        if (state === "removed")
          await c.query(
            `UPDATE connector_jobs SET state='cancelled',lease=NULL WHERE workspace_id=$1 AND destination=$2 AND state IN ('queued','leased','review')`,
            params,
          );
        await audit(c, trace, w, user.id, "connector." + change.action, w);
        return { state };
      },
    );
  });
}
