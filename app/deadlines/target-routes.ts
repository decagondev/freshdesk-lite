import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { actor } from "../identity.ts";
import { command } from "../commands.ts";
import { audit } from "../audit.ts";
import { missing, Problem } from "../http.ts";
import { currentCalendar } from "./calendar-routes.ts";
import {
  policy,
  sample,
  selectTargets,
  currentPolicy,
  checkPolicy,
} from "./targets.ts";

export function targetRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/targets";
  app.get(path, async (req) => {
    const { workspace_id: w } = await actor(db, req, ["admin"]);
    const calendar = await currentCalendar(db, w);
    return {
      policy: await currentPolicy(db, w),
      calendar_revision: calendar?.revision ?? 0,
      available: calendar?.enabled ?? false,
    };
  });
  const change = z.strictObject({
    policy,
    calendar_revision: z.number().int().nonnegative(),
  });
  app.post(path + "/preview", async (req) => {
    const { workspace_id: w } = await actor(db, req, ["admin"]);
    const input = change.extend({ sample }).parse(req.body);
    await checkPolicy(db, w, input.policy, input.sample);
    const calendar = await currentCalendar(db, w);
    if (
      (calendar?.revision ?? 0) !== input.calendar_revision ||
      (await currentPolicy(db, w)).revision !== input.policy.revision
    )
      throw new Problem(
        409,
        "Calendar or policy changed. Refresh before previewing.",
      );
    const draft = { ...input.policy, revision: input.policy.revision + 1 };
    if (!draft.enabled || !calendar?.enabled)
      return {
        reason: draft.enabled ? "calendar_off" : "disabled",
        targets: null,
      };
    return {
      ...selectTargets(draft, input.sample),
      calendar_revision: calendar.revision,
    };
  });
  app.post(path, async (req) => {
    const changeSet = change.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "targets.publish",
      changeSet,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [w]);
        const p = changeSet.policy;
        const previous = await currentPolicy(c, w);
        const calendar = await currentCalendar(c, w);
        if (
          previous.revision !== p.revision ||
          changeSet.calendar_revision !== (calendar?.revision ?? 0)
        )
          throw new Problem(
            409,
            "Calendar or policy changed. Refresh before publishing.",
          );
        if (p.enabled && !calendar?.enabled)
          throw new Problem(409, "Enable the business calendar first.");
        await checkPolicy(c, w, p);
        const revision = p.revision + 1;
        await c.query(
          "INSERT INTO service_policies(workspace_id,revision,enabled,defaults,overrides,actor_id,pauses) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            w,
            revision,
            p.enabled,
            p.defaults,
            JSON.stringify(p.overrides),
            user.id,
            p.pauses ?? [],
          ],
        );
        await audit(
          c,
          trace,
          w,
          user.id,
          p.enabled ? "targets.enabled" : "targets.disabled",
          w,
        );
        return { revision, enabled: p.enabled };
      },
    );
  });
  app.get("/v1/agent/tickets/:id/targets", async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const {
      rows: [item],
    } = await db.query(
      `SELECT (SELECT json_agg(json_build_object('version',s.version,'priority',s.priority,
 'reason',s.reason,'policy_revision',s.policy_revision,'calendar_revision',s.calendar_revision,'targets',s.targets) ORDER BY s.version)
 FROM service_selections s WHERE s.workspace_id=t.workspace_id AND s.ticket_id=t.id) AS selections
 FROM tickets t WHERE workspace_id=$1 AND id=$2 AND staff_can_read(workspace_id,$3,group_id,assignee_id)`,
      [user.workspace_id, id, user.id],
    );
    return item ? (item.selections ?? []) : missing();
  });
}
