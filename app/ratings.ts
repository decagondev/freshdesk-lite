import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { command, requireTicket } from "./commands.ts";
import { audit } from "./audit.ts";
import { ticketId } from "./lifecycle.ts";
import { missing, Problem } from "./http.ts";
const settings = z.strictObject({
  mode: z.enum(["off", "local", "simulated"]),
});
const feedback = z.strictObject({
  suggestion: z.uuid(),
  version: z.number().int().nonnegative(),
  rating: z.enum(["helpful", "unhelpful"]),
  reason: z.enum([
    "accurate",
    "clear",
    "incomplete",
    "incorrect",
    "irrelevant",
    "tone",
  ]),
});
export function ratings(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/tickets/:id/ratings",
    admin = "/v1/admin/ratings";
  app.get(admin, async (req) => {
    const u = await actor(db, req, ["admin"]);
    return (
      await db.query(
        "SELECT suggestion_ratings AS mode FROM workspaces WHERE id=$1",
        [u.workspace_id],
      )
    ).rows[0];
  });
  app.post(admin, async (req) => {
    const data = settings.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "ratings.configure",
      data,
      async ({ c, user, trace }) => {
        await c.query(
          "UPDATE workspaces SET suggestion_ratings=$2 WHERE id=$1",
          [user.workspace_id, data.mode],
        );
        await audit(
          c,
          trace,
          user.workspace_id,
          user.id,
          "ratings." + data.mode,
          user.workspace_id,
        );
        return data;
      },
    );
  });
  app.get(path, async (req) => {
    const u = await actor(db, req, ["agent", "admin"]),
      ticket = ticketId(req.params);
    await requireTicket(db, u, ticket);
    return (
      await db.query(
        `SELECT s.id AS suggestion,s.created_at,s.state,coalesce(r.version,0) AS version,r.rating,r.reason
 FROM suggestion_reviews s JOIN workspaces w ON w.id=s.workspace_id AND w.suggestion_ratings<>'off'
 JOIN tickets t ON (t.workspace_id,t.id)=(s.workspace_id,s.ticket_id)
 LEFT JOIN LATERAL(SELECT version,rating,reason FROM suggestion_ratings
 WHERE workspace_id=s.workspace_id AND suggestion=s.id ORDER BY version DESC LIMIT 1) r ON true
 WHERE s.workspace_id=$1 AND s.actor_id=$2 AND s.ticket_id=$3 AND staff_can_read(s.workspace_id,$2,t.group_id,t.assignee_id)
 ORDER BY s.created_at DESC,s.id LIMIT 20`,
        [u.workspace_id, u.id, ticket],
      )
    ).rows;
  });
  app.post(path, async (req) => {
    const ticket = ticketId(req.params),
      data = feedback.parse(req.body);
    let simulated = false;
    return command(
      db,
      req,
      ["agent", "admin"],
      "ratings.save",
      { ticket, ...data },
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        const {
          rows: [last],
        } = await c.query(
          "SELECT max(version) AS version FROM suggestion_ratings WHERE workspace_id=$1 AND suggestion=$2",
          [w, data.suggestion],
        );
        if ((last.version ?? 0) !== data.version)
          throw new Problem(409, "Rating changed. Refresh before correcting.");
        const version = data.version + 1;
        const ref = [w, data.suggestion, version];
        await c.query(
          "INSERT INTO suggestion_ratings(workspace_id,suggestion,version,rating,reason) VALUES($1,$2,$3,$4,$5)",
          [...ref, data.rating, data.reason],
        );
        if (simulated)
          await c.query(
            "INSERT INTO simulated_ratings(workspace_id,suggestion,version) VALUES($1,$2,$3)",
            ref,
          );
        await audit(c, trace, w, user.id, "ratings.recorded", data.suggestion);
        return { version };
      },
      async ({ c, user }) => {
        const {
          rows: [owner],
        } = await c.query(
          `SELECT w.suggestion_ratings AS mode FROM suggestion_reviews s
 JOIN workspaces w ON w.id=s.workspace_id WHERE s.workspace_id=$1 AND s.id=$2 AND s.actor_id=$3 AND s.ticket_id=$4
 FOR UPDATE OF s FOR SHARE OF w`,
          [user.workspace_id, data.suggestion, user.id, ticket],
        );
        if (!owner) missing();
        if (owner.mode === "off")
          throw new Problem(409, "Suggestion feedback is off.");
        simulated = owner.mode === "simulated";
      },
    );
  });
}
