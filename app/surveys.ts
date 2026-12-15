import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { command, type Command } from "./commands.ts";
import { missing, Problem } from "./http.ts";

export async function surveyTransition(
  ctx: Command,
  id: string,
  version: number,
  status: string,
) {
  const { c, user, trace } = ctx,
    w = user.workspace_id;
  if (status === "open") {
    const removed = await c.query(
      "UPDATE surveys SET invalidated_at=clock_timestamp() WHERE workspace_id=$1 AND ticket_id=$2 AND invalidated_at IS NULL RETURNING id",
      [w, id],
    );
    for (const row of removed.rows)
      await audit(c, trace, w, user.id, "survey.reopened", row.id);
  }
  if (status !== "resolved") return;
  const { rows } = await c.query(
    `INSERT INTO surveys(workspace_id,ticket_id,requester_id,version,expires_at)
 SELECT t.workspace_id,t.id,t.requester_id,$3,statement_timestamp()+cfg.days*interval '24 hours'
 FROM tickets t JOIN members m ON (t.workspace_id,t.requester_id)=(m.workspace_id,m.id)
 JOIN survey_settings cfg ON cfg.workspace_id=t.workspace_id
 WHERE t.workspace_id=$1 AND t.id=$2 AND cfg.enabled AND m.active AND m.channel IS NULL AND m.role='requester'
 FOR SHARE OF cfg ON CONFLICT DO NOTHING RETURNING id`,
    [w, id, version],
  );
  if (rows.length)
    await audit(c, trace, w, user.id, "survey.invited", rows[0].id);
}
const settings = z.strictObject({
  revision: z.number().int().nonnegative(),
  enabled: z.boolean(),
  days: z.number().int().min(1).max(30),
});
const feedback = z.strictObject({
  score: z.number().int().min(1).max(5),
  comment: z
    .string()
    .trim()
    .max(1000)
    .regex(/^[^\x00]*$/)
    .optional(),
});
const current =
  "SELECT revision,enabled,days FROM survey_settings WHERE workspace_id=$1";
export function surveyRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/surveys";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]);
    return (
      (await db.query(current, [user.workspace_id])).rows[0] ?? {
        revision: 0,
        enabled: false,
        days: 7,
      }
    );
  });
  app.post(path, async (req) => {
    const input = settings.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "survey.configure",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [w]);
        const revision = (await c.query(current, [w])).rows[0]?.revision ?? 0;
        if (input.revision !== revision)
          throw new Problem(
            409,
            "Survey settings changed. Reload before saving.",
          );
        await c.query(
          `INSERT INTO survey_settings(workspace_id,revision,enabled,days) VALUES($1,$2,$3,$4)
 ON CONFLICT(workspace_id) DO UPDATE SET revision=excluded.revision,enabled=excluded.enabled,days=excluded.days`,
          [w, revision + 1, input.enabled, input.days],
        );
        if (!input.enabled)
          await c.query(
            "UPDATE surveys SET invalidated_at=clock_timestamp() WHERE workspace_id=$1 AND invalidated_at IS NULL AND answered_at IS NULL",
            [w],
          );
        await audit(
          c,
          trace,
          w,
          user.id,
          input.enabled ? "survey.enabled" : "survey.disabled",
          w,
        );
        return { ...input, revision: revision + 1 };
      },
    );
  });
  app.get("/v1/me/tickets/:id/survey", async (req) => {
    const user = await actor(db, req, ["requester"]);
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const { rows } = await db.query(
      `SELECT s.id,s.expires_at FROM tickets t
 LEFT JOIN surveys s ON (s.workspace_id,s.ticket_id,s.requester_id)=(t.workspace_id,t.id,t.requester_id)
 AND s.invalidated_at IS NULL AND s.answered_at IS NULL AND s.expires_at>clock_timestamp()
 WHERE t.workspace_id=$1 AND t.id=$2 AND t.requester_id=$3`,
      [user.workspace_id, id, user.id],
    );
    if (!rows.length) missing();
    return { invitation: rows[0].id ? rows[0] : null };
  });
  app.post("/v1/me/surveys/:id", async (req) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const input = feedback.parse(req.body);
    return command(
      db,
      req,
      ["requester"],
      "survey.rate:" + id,
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        const {
          rows: [survey],
        } = await c.query(
          `SELECT s.* FROM surveys s JOIN tickets t ON
 (t.workspace_id,t.id,t.requester_id)=(s.workspace_id,s.ticket_id,s.requester_id)
 WHERE s.workspace_id=$1 AND s.id=$2 AND s.requester_id=$3 FOR UPDATE OF s`,
          [w, id, user.id],
        );
        if (!survey) missing();
        const comment = input.comment || null;
        if (survey.answered_at) {
          if (survey.score !== input.score || survey.comment !== comment)
            throw new Problem(409, "Feedback already received.");
          return { received: true };
        }
        const accepted = await c.query(
          `UPDATE surveys SET score=$3,comment=$4,answered_at=clock_timestamp()
 WHERE workspace_id=$1 AND id=$2 AND invalidated_at IS NULL AND expires_at>clock_timestamp()`,
          [w, id, input.score, comment],
        );
        if (!accepted.rowCount)
          throw new Problem(410, "This invitation has ended.");
        await audit(c, trace, w, user.id, "survey.answered", id);
        return { received: true };
      },
    );
  });
}
