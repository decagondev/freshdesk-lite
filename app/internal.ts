import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { command } from "./commands.ts";
import { rosterLock } from "./assignment.ts";
import { audit } from "./audit.ts";
import { Problem, missing } from "./http.ts";

const ref = { id: z.uuid(), version: z.number().int().positive() };
const content = {
  title: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[^\r\n\0]+$/),
  body: z
    .string()
    .trim()
    .min(1)
    .max(20000)
    .regex(/^[^\0]+$/),
  team: z.uuid(),
};
const edit = z.union([
  z.strictObject({ action: z.literal("toggle"), enabled: z.boolean() }),
  z.strictObject({ action: z.literal("create"), ...content }),
  z.strictObject({ action: z.literal("save"), ...content, ...ref }),
  z.strictObject({ action: z.enum(["approve", "withdraw"]), ...ref }),
]);

export function internal(app: FastifyInstance, db: Pool) {
  app.get("/v1/agent/internal", async (req) => {
    const u = await actor(db, req, ["agent", "admin"]);
    const w = u.workspace_id;
    const {
      rows: [desk],
    } = await db.query(
      "SELECT internal_guidance AS enabled FROM workspaces WHERE id=$1",
      [w],
    );
    const articles = (
      await db.query(
        "SELECT id,title,body,revision,name FROM guides_for($1,$2) ORDER BY title,id",
        [w, u.id],
      )
    ).rows;
    if (u.role !== "admin" || !desk.enabled) return { ...desk, articles };
    const groups = (
      await db.query(
        "SELECT id,name FROM support_groups WHERE workspace_id=$1 AND active ORDER BY name",
        [w],
      )
    ).rows;
    const drafts = (
      await db.query(
        `SELECT a.id,a.version,r.title,r.body,r.team,r.approved,r.action,g.name FROM internal_guides a
 JOIN internal_revisions r ON (r.workspace_id,r.guide_id,r.version)=(a.workspace_id,a.id,a.version)
 JOIN support_groups g ON (g.workspace_id,g.id)=(r.workspace_id,r.team)
 WHERE a.workspace_id=$1 ORDER BY r.recorded_at DESC`,
        [w],
      )
    ).rows;
    return { ...desk, articles, groups, drafts };
  });
  app.post("/v1/admin/internal", { bodyLimit: 128000 }, async (req) => {
    const input = edit.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "guide.edit",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        if (input.action === "toggle") {
          await c.query(
            "UPDATE workspaces SET internal_guidance=$2 WHERE id=$1",
            [w, input.enabled],
          );
          await audit(
            c,
            trace,
            w,
            user.id,
            input.enabled ? "guide.enabled" : "guide.disabled",
            w,
          );
          return { enabled: input.enabled };
        }
        await rosterLock(c, w, false);
        if (
          !(
            await c.query(
              "SELECT 1 FROM workspaces WHERE id=$1 AND internal_guidance FOR SHARE",
              [w],
            )
          ).rowCount
        )
          throw new Problem(409, "Enable staff guidance first.");
        const current =
          input.action === "create"
            ? (
                await c.query(
                  "INSERT INTO internal_guides(workspace_id) VALUES ($1) RETURNING id,version",
                  [w],
                )
              ).rows[0]
            : ((
                await c.query(
                  `SELECT a.id,a.version,r.title,r.body,r.team,r.approved,r.action FROM internal_guides a
 JOIN internal_revisions r ON (r.workspace_id,r.guide_id,r.version)=(a.workspace_id,a.id,a.version)
 WHERE a.workspace_id=$1 AND a.id=$2 FOR UPDATE OF a`,
                  [w, input.id],
                )
              ).rows[0] ?? missing());
        if ("version" in input && current.version !== input.version)
          throw new Problem(409, "Refresh the current revision.");
        const draft = "team" in input ? input : current;
        if (
          input.action !== "withdraw" &&
          !(
            await c.query(
              "SELECT 1 FROM support_groups WHERE workspace_id=$1 AND id=$2 AND active FOR SHARE",
              [w, draft.team],
            )
          ).rowCount
        )
          missing();
        if (
          (input.action === "withdraw" && !current.approved) ||
          (input.action === "approve" && current.action === "approve")
        )
          throw new Problem(409, "Review the current approval.");
        const { id } = current,
          version = current.version + 1;
        const action = input.action === "create" ? "save" : input.action;
        const approved =
          action === "approve"
            ? current.version
            : action === "withdraw"
              ? null
              : current.approved;
        await c.query(
          `INSERT INTO internal_revisions(workspace_id,guide_id,version,team,title,body,approved,editor,action)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            w,
            id,
            version,
            draft.team,
            draft.title,
            draft.body,
            approved,
            user.id,
            action,
          ],
        );
        await c.query(
          "UPDATE internal_guides SET version=$3 WHERE workspace_id=$1 AND id=$2",
          [w, id, version],
        );
        await audit(c, trace, w, user.id, "guide." + action, id);
        return { id, version };
      },
    );
  });
}
