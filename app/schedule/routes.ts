import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "../identity.ts";
import { command } from "../commands.ts";
import { audit } from "../audit.ts";
import { missing } from "../http.ts";
import { waitingRoutes } from "./waiting.ts";
import { schedule } from "./queue.ts";
export function scheduleRoutes(app: FastifyInstance, db: Pool) {
  waitingRoutes(app, db);
  const path = "/v1/admin/schedule";
  app.get(path, async (req) => {
    const { workspace_id: w } = await actor(db, req, ["admin"]);
    return (
      await db.query(
        `SELECT actions_paused AS paused,
   (SELECT count(*)::int FROM delayed_actions WHERE workspace_id=$1 AND state='waiting') AS waiting,
   (SELECT count(*)::int FROM delayed_actions WHERE workspace_id=$1 AND state='leased') AS leased,
   (SELECT count(*)::int FROM delayed_actions WHERE workspace_id=$1 AND state='failed') AS failed,
   (SELECT json_agg(recent) FROM (SELECT t.number,j.state,j.attempts,j.due_at,j.kind,j.revision FROM delayed_actions j JOIN tickets t ON (j.workspace_id,j.ticket_id)=(t.workspace_id,t.id)
   WHERE j.workspace_id=$1 ORDER BY j.due_at DESC,j.id LIMIT 20) recent) AS items
   FROM workspaces WHERE id=$1`,
        [w],
      )
    ).rows[0];
  });
  app.post(path, async (req) => {
    const input = z
      .union([
        z.strictObject({ paused: z.boolean() }),
        z.strictObject({ probe: z.number().int().positive().max(2147483647) }),
      ])
      .parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "schedule.control",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        if ("paused" in input) {
          await c.query("UPDATE workspaces SET actions_paused=$2 WHERE id=$1", [
            w,
            input.paused,
          ]);
          await audit(
            c,
            trace,
            w,
            user.id,
            input.paused ? "action.paused" : "action.resumed",
            w,
          );
          return input;
        }
        const {
          rows: [ticket],
        } = await c.query(
          "SELECT id,version FROM tickets WHERE workspace_id=$1 AND number=$2",
          [w, input.probe],
        );
        if (!ticket) missing();
        const id = await schedule(c, {
          workspace_id: w,
          ticket_id: ticket.id,
          expected_version: ticket.version,
          operation_key: "probe:" + trace,
          kind: "probe",
          revision: 0,
          due_at: new Date(Date.now() + 60000),
        });
        await audit(c, trace, w, user.id, "action.probe", id);
        return { id };
      },
    );
  });
}
