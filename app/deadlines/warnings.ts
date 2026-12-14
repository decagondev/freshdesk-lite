import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Pool } from "pg";
import type { FastifyInstance } from "fastify";
import { audit } from "../audit.ts";
import { tx } from "../database.ts";
import { command } from "../commands.ts";
import { actor } from "../identity.ts";
import { Problem } from "../http.ts";
import { currentPolicy } from "./targets.ts";
import { schedule, type Effect } from "../schedule/queue.ts";

const config = z.strictObject({
  revision: z.number().int().nonnegative(),
  enabled: z.boolean(),
  minutes: z.number().int().min(1).max(1440),
});
const current =
  "SELECT revision,enabled,minutes FROM warning_settings WHERE workspace_id=$1 ORDER BY revision DESC LIMIT 1";
export function warningRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/deadline-alerts";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]);
    return (
      (await db.query(current, [user.workspace_id])).rows[0] ?? {
        revision: 0,
        enabled: false,
        minutes: 30,
      }
    );
  });
  app.post(path, async (req) => {
    const input = config.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "deadline.alerts",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [w]);
        const previous = (await c.query(current, [w])).rows[0];
        if ((previous?.revision ?? 0) !== input.revision)
          throw new Problem(
            409,
            "Alert settings changed. Reload before saving.",
          );
        const revision = input.revision + 1;
        await c.query(
          "INSERT INTO warning_settings(workspace_id,revision,enabled,minutes,actor_id) VALUES($1,$2,$3,$4,$5)",
          [w, revision, input.enabled, input.minutes, user.id],
        );
        await audit(
          c,
          trace,
          w,
          user.id,
          input.enabled
            ? "deadline.alerts_enabled"
            : "deadline.alerts_disabled",
          w,
        );
        return { ...input, revision };
      },
    );
  });
  app.post("/v1/admin/targets/stop", async (req) => {
    const expected = z
      .strictObject({
        policy: z.number().int().nonnegative(),
        alerts: z.number().int().nonnegative(),
      })
      .parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "deadline.stop",
      expected,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [w]);
        const policy = await currentPolicy(c, w);
        const alerts = (await c.query(current, [w])).rows[0];
        if (
          policy.revision !== expected.policy ||
          (alerts?.revision ?? 0) !== expected.alerts
        )
          throw new Problem(
            409,
            "Targets or alerts changed. Reload to review before stopping.",
          );
        if (policy.enabled)
          await c.query(
            `INSERT INTO service_policies(workspace_id,revision,enabled,defaults,overrides,actor_id,pauses)
    SELECT workspace_id,revision+1,false,defaults,overrides,$3,pauses FROM service_policies WHERE workspace_id=$1 AND revision=$2`,
            [w, policy.revision, user.id],
          );
        if (alerts?.enabled)
          await c.query(
            `INSERT INTO warning_settings(workspace_id,revision,enabled,minutes,actor_id)
    VALUES($1,$2,false,$3,$4)`,
            [w, alerts.revision + 1, alerts.minutes, user.id],
          );
        await audit(c, trace, w, user.id, "deadline.stopped", w);
        return { stopped: true };
      },
    );
  });
  app.get("/v1/agent/deadline-alerts", async (req) => {
    const user = await actor(db, req, ["admin", "agent"]);
    return (
      await db.query(
        `SELECT a.ticket_id,t.number,a.kind,a.due_at,a.stage,a.sent_at
 FROM deadline_alerts a JOIN tickets t ON (a.workspace_id,a.ticket_id)=(t.workspace_id,t.id)
 JOIN alert_candidates d ON (d.workspace_id,d.ticket_id,d.version,d.kind,d.due_at,d.lead_id,d.stage)=
 (a.workspace_id,a.ticket_id,a.version,a.kind,a.due_at,a.lead_id,a.stage)
 WHERE a.workspace_id=$1 AND a.lead_id=$2 AND (a.stage='escalation' OR a.due_at>now())
 ORDER BY a.sent_at DESC,a.action_id LIMIT 50`,
        [user.workspace_id, user.id],
      )
    ).rows;
  });
}

// A worker pass invalidates obsolete jobs before planning up to 50 more.
// The alert ledger prevents a new ticket version from repeating an accepted effect.
export function prepareWarnings(db: Pool, w: string, now = () => new Date()) {
  return tx(db, async (c) => {
    const at = now();
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,61))", [w]);
    const { rows: stale } = await c.query(
      `WITH stale AS (
 SELECT j.id FROM delayed_actions j WHERE j.workspace_id=$1 AND j.kind IN ('warning','escalation') AND j.state='waiting'
 AND NOT EXISTS(SELECT 1 FROM alert_candidates a WHERE a.workspace_id=$1 AND a.operation_key=j.operation_key AND (a.stage='escalation' OR a.due_at>$2))
 ORDER BY j.due_at LIMIT 100 FOR UPDATE SKIP LOCKED)
 UPDATE delayed_actions j SET state='cancelled' FROM stale WHERE j.workspace_id=$1 AND j.id=stale.id RETURNING j.id`,
      [w, at],
    );
    for (const row of stale)
      await audit(c, randomUUID(), w, null, "action.cancelled", row.id);
    const { rows } = await c.query(
      `SELECT a.* FROM alert_candidates a WHERE a.workspace_id=$1
 AND (a.stage='escalation' OR a.due_at>$2)
 AND NOT EXISTS(SELECT 1 FROM delayed_actions j WHERE j.workspace_id=a.workspace_id AND j.operation_key=a.operation_key)
 AND NOT EXISTS(SELECT 1 FROM deadline_alerts x WHERE
 (x.workspace_id,x.ticket_id,x.version,x.kind,x.due_at,x.stage)=(a.workspace_id,a.ticket_id,a.version,a.kind,a.due_at,a.stage))
 ORDER BY a.threshold,a.operation_key LIMIT 50`,
      [w, at],
    );
    for (const row of rows)
      await schedule(c, {
        workspace_id: w,
        ticket_id: row.ticket_id,
        operation_key: row.operation_key,
        revision: row.revision,
        kind: row.stage,
        expected_version: row.expected_version,
        due_at: row.threshold,
      });
    return { planned: rows.length, cancelled: stale.length };
  });
}

export const alertLead: Effect = async (c, job, ticket, at) => {
  const w = ticket.workspace_id;
  const { rowCount } = await c.query(
    `INSERT INTO deadline_alerts(workspace_id,ticket_id,version,kind,due_at,stage,lead_id,action_id,sent_at)
 SELECT workspace_id,ticket_id,version,kind,due_at,stage,lead_id,$4,$5
 FROM alert_candidates WHERE workspace_id=$1 AND ticket_id=$2 AND operation_key=$3 AND threshold<=$5
 AND (stage='escalation' OR due_at>$5) ON CONFLICT DO NOTHING`,
    [w, ticket.id, job.operation_key, job.id, at],
  );
  if (!rowCount) return "cancelled";
  await audit(c, randomUUID(), w, null, "deadline." + job.kind, job.id);
  return "applied";
};
