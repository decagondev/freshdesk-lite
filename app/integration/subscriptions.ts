import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { approved } from "../connectors/events.ts";
import { actor } from "../identity.ts";
import { command } from "../commands.ts";
import { audit } from "../audit.ts";
import { Problem, missing } from "../http.ts";
import { eligibleClient, kinds } from "./delivery.ts";

const identity = { id: z.uuid(), version: z.number().int().positive() };
const update = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("subscribe"),
    client_id: z.uuid(),
    destination: approved,
    kind: kinds,
  }),
  z.strictObject({
    ...identity,
    action: z.enum(["pause", "resume", "rotate", "remove"]),
  }),
  z.strictObject({
    ...identity,
    action: z.enum(["replay", "reconcile"]),
    event_id: z.uuid(),
  }),
]);
export function subscriptionRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/subscriptions";
  app.get(path, async (req) => {
    const { workspace_id: w } = await actor(db, req, ["admin"]);
    const clients = (
      await db.query(
        `SELECT i.id,i.label,i.group_id,g.name AS team FROM integration_clients i
 LEFT JOIN support_groups g ON (g.workspace_id,g.id)=(i.workspace_id,i.group_id)
 WHERE i.workspace_id=$1 AND ${eligibleClient} ORDER BY i.label,i.id`,
        [w],
      )
    ).rows;
    const subscriptions = (
      await db.query(
        `SELECT s.*,i.label,(${eligibleClient}) AS eligible FROM change_subscriptions s
 JOIN integration_clients i ON (s.workspace_id,s.client_id)=(i.workspace_id,i.id)
 WHERE s.workspace_id=$1 ORDER BY s.created_at DESC`,
        [w],
      )
    ).rows;
    const deliveries = (
      await db.query(
        `SELECT subscription_id,event_id,change_id,position,state,attempts,replays,outcome,action FROM change_deliveries
 WHERE workspace_id=$1 ORDER BY (state='review') DESC,position DESC,event_id LIMIT 100`,
        [w],
      )
    ).rows;
    return {
      clients,
      subscriptions,
      deliveries,
      destinations: approved.options,
      kinds: kinds.options,
    };
  });
  app.post(path, async (req) => {
    const change = update.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "subscription.manage",
      change,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        if (change.action === "subscribe") {
          const {
            rows: [client],
          } = await c.query(
            `SELECT i.group_id FROM integration_clients i WHERE i.workspace_id=$1 AND i.id=$2 AND ${eligibleClient} FOR SHARE`,
            [w, change.client_id],
          );
          if (!client) missing();
          if (
            client.group_id &&
            ["contacts", "users", "companies"].includes(change.kind)
          )
            throw new Problem(
              403,
              "Choose a workspace reader for directory changes.",
            );
          const {
            rows: [s],
          } = await c.query(
            `INSERT INTO change_subscriptions(workspace_id,client_id,destination,kind)
 VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id,version,state`,
            [w, change.client_id, change.destination, change.kind],
          );
          if (!s) throw new Problem(409, "Subscription already exists.");
          await audit(c, trace, w, user.id, "subscription.created", s.id);
          return s;
        }
        const {
          rows: [s],
        } = await c.query(
          `SELECT s.*,(${eligibleClient}) AS eligible FROM change_subscriptions s
 JOIN integration_clients i ON (i.workspace_id,i.id)=(s.workspace_id,s.client_id)
 WHERE s.workspace_id=$1 AND s.id=$2 AND s.version=$3 AND s.state<>'removed' FOR SHARE OF i FOR UPDATE OF s`,
          [w, change.id, change.version],
        );
        if (!s) throw new Problem(409, "Refresh the subscription.");
        if (
          !s.eligible &&
          change.action !== "remove" &&
          change.action !== "pause"
        )
          throw new Problem(409, "Reader unavailable.");
        if ("event_id" in change) {
          if (s.state !== "active")
            throw new Problem(409, "Resume this subscription before recovery.");
          const args = [w, s.id, change.event_id];
          const {
            rows: [event],
          } = await c.query(
            "SELECT state FROM change_deliveries WHERE workspace_id=$1 AND subscription_id=$2 AND event_id=$3 FOR UPDATE",
            args,
          );
          if (
            !event ||
            !(
              change.action === "replay"
                ? ["review", "delivered"]
                : ["review", "queued"]
            ).includes(event.state)
          )
            throw new Problem(409, "Refresh delivery history.");
          const accepted =
            change.action === "reconcile" &&
            (
              await c.query(
                "SELECT 1 FROM local_change_receipts WHERE workspace_id=$1 AND subscription_id=$2 AND event_id=$3",
                args,
              )
            ).rowCount;
          const state = accepted ? "delivered" : "queued";
          await c.query(
            `UPDATE change_deliveries SET state=$4,outcome=$5,due=now(),attempts=CASE WHEN $4='queued' THEN 0 ELSE attempts END,
 replays=replays+CASE WHEN $4='queued' THEN 1 ELSE 0 END WHERE workspace_id=$1 AND subscription_id=$2 AND event_id=$3`,
            [...args, state, change.action],
          );
          await audit(
            c,
            trace,
            w,
            user.id,
            "subscription." + change.action,
            change.event_id,
          );
          return { state };
        }
        if (
          (change.action === "pause" && s.state !== "active") ||
          (change.action === "resume" && s.state !== "paused")
        )
          throw new Problem(409, "Refresh the subscription.");
        const state = {
          pause: "paused",
          resume: "active",
          remove: "removed",
          rotate: s.state,
        }[change.action];
        const {
          rows: [result],
        } = await c.query(
          `UPDATE change_subscriptions SET state=$3,version=version+1,key_version=key_version+$4
 WHERE workspace_id=$1 AND id=$2 RETURNING id,state,version,key_version`,
          [w, s.id, state, change.action === "rotate" ? 1 : 0],
        );
        await audit(
          c,
          trace,
          w,
          user.id,
          "subscription." + change.action,
          s.id,
        );
        return result;
      },
    );
  });
}
