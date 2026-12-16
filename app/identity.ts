import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { rosterLock } from "./assignment.ts";
import { leaveGroups, releaseMember } from "./groups.ts";
import { revokeLinks } from "./contact-links.ts";
import { verifiedRequester } from "./contacts.ts";
import { audit } from "./audit.ts";
import { tx } from "./database.ts";
import { Problem, missing } from "./http.ts";

export type Role = "admin" | "agent" | "requester";
export type Actor = {
  workspace_id: string;
  id: string;
  role: Role;
  staff_scope?: "workspace" | "restricted" | "lead";
  name: string;
  workspace: string;
};
export type LoginMail = { workspace: string; email: string; code: string };
export type DeliverLogin = (mail: LoginMail) => Promise<void>;
const cookie = "desk_session";
const token = () => randomBytes(24).toString("base64url");
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const email = z.string().trim().toLowerCase().max(254).email();
const target = z
  .object({ workspace: z.string().trim().min(1).max(64), email })
  .strict();
const loginLimit = {
  config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
};
const publicFields = "m.id,m.workspace_id,m.name,m.role,w.slug AS workspace";

export async function actor(
  db: Pool | PoolClient,
  req: FastifyRequest,
  roles?: Role[],
): Promise<Actor> {
  const value = req.cookies[cookie];
  if (value) {
    const {
      rows: [user],
    } = await db.query<Actor>(
      `SELECT ${publicFields},m.staff_scope FROM sessions s
     JOIN members m ON (s.workspace_id,s.member_id)=(m.workspace_id,m.id)
     JOIN workspaces w ON m.workspace_id=w.id
     WHERE s.digest=$1 AND s.expires_at>now() AND m.active`,
      [digest(value)],
    );
    if (user) {
      if (user.role === "agent" && user.staff_scope !== "workspace") {
        // Restricted profiles opt into explicitly scoped surfaces. Directory and voice intake remain workspace-only.
        const path = req.routeOptions.url ?? "";
        const permitted = [
          "/",
          "/v1/me",
          "/v1/agent/tickets",
          "/v1/agent/export",
          "/v1/agent/tickets/:id",
          "/v1/agent/tickets/:id/merge-preview",
          "/v1/agent/tickets/:id/links",
          "/v1/agent/tickets/:id/history",
          "/v1/agent/tickets/:id/targets",
          "/v1/agent/tickets/:id/evidence",
          "/v1/agent/tickets/:id/suggestions",
          "/v1/agent/tickets/:id/suggestions/review",
          "/v1/agent/tickets/:id/ratings",
          "/v1/agent/tickets/:id/presets",
          "/v1/agent/tickets/:id/presence",
          "/v1/agent/tickets/:id/classification",
          "/v1/agent/tickets/:id/tracker-sync",
          "/v1/agent/tickets/:id/tracker",
          "/v1/agent/tickets/:id/escalation",
          "/v1/agent/tickets/:ticket/snippets/:snippet",
          "/v1/agent/internal",
          "/v1/agent/tickets/:id/guidance",
          "/v1/agent/snippets",
          "/v1/screenshots/:id/grant",
          "/v1/screenshots/:grant",
          "/v1/documents",
          "/v1/documents/:id/complete",
          "/v1/documents/:id/grant",
          "/v1/documents/:grant",
          "/v1/agent/sandbox/engineering/issues/:number",
          "/v1/agent/chat",
          "/v1/agent/calls",
          "/v1/agent/calls/complete",
          "/v1/agent/tickets/:id/replies",
          "/v1/agent/tickets/:id/audience",
          "/v1/agent/tickets/:id/proposals",
          "/v1/agent/tickets/:id/notes",
          "/v1/agent/alerts",
          "/v1/agent/deadline-alerts",
          "/v1/agent/views",
        ];
        if (user.staff_scope === "lead")
          permitted.push(
            "/v1/agent/tickets/:id/merge",
            "/v1/agent/reports",
            "/v1/agent/reports/export",
            "/v1/agent/feedback",
            "/v1/agent/groups",
            "/v1/agent/batch/preview",
            "/v1/agent/batch/commit",
          );
        if (!permitted.includes(path))
          throw new Problem(403, "Permission required");
      }
      if (roles && !roles.includes(user.role))
        throw new Problem(403, "Permission required");
      return user;
    }
  }
  throw new Problem(401, "Sign in required");
}

async function challenge(
  db: PoolClient,
  correlation: string,
  workspace: string,
  address: string,
) {
  const code = token();
  const result = await db.query(
    `INSERT INTO login_challenges (workspace_id,member_id,digest)
  SELECT m.workspace_id,m.id,$3 FROM members m JOIN workspaces w ON w.id=m.workspace_id
  WHERE w.slug=$1 AND m.email=$2 AND m.active RETURNING workspace_id,member_id`,
    [workspace, address, digest(code)],
  );
  if (!result.rowCount) return;
  const info = result.rows[0];
  await audit(
    db,
    correlation,
    info.workspace_id,
    null,
    "login.requested",
    info.member_id,
  );
  return { workspace, email: address, code };
}

export function identity(
  app: FastifyInstance,
  db: Pool,
  deliver: DeliverLogin,
) {
  app.post("/v1/login", loginLimit, async (req, res) => {
    const { workspace, email } = target.parse(req.body);
    const mail = await tx(db, (c) => challenge(c, req.id, workspace, email));
    if (mail) await deliver(mail);
    return res.code(202).send({ requested: true });
  });
  app.post("/v1/verify", loginLimit, async (req, res) => {
    const { workspace, email, code } = target
      .extend({ code: z.string().trim().length(32) })
      .strict()
      .parse(req.body);
    const session = token();
    const user = await tx(db, async (c) => {
      const {
        rows: [member],
      } = await c.query<Actor>(
        `DELETE FROM login_challenges a USING members m,workspaces w
       WHERE (a.workspace_id,a.member_id)=(m.workspace_id,m.id)
       AND w.id=m.workspace_id AND w.slug=$1 AND m.email=$2 AND m.active
       AND a.digest=$3 AND a.expires_at>now() RETURNING ${publicFields}`,
        [workspace, email, digest(code)],
      );
      if (!member) throw new Problem(401, "Invalid or expired code");
      if (member.role === "requester")
        await verifiedRequester(c, member.workspace_id, member.id, "portal");
      await c.query(
        "INSERT INTO sessions(workspace_id,member_id,digest) VALUES ($1,$2,$3)",
        [member.workspace_id, member.id, digest(session)],
      );
      await audit(
        c,
        req.id,
        member.workspace_id,
        member.id,
        "login.verified",
        member.id,
      );
      return member;
    });
    res.setCookie(cookie, session, {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      maxAge: 28800,
    });
    return user;
  });
  app.get("/v1/me", (req) => actor(db, req));
  app.post("/v1/logout", async (req, res) => {
    await tx(db, async (c) => {
      const {
        rows: [record],
      } = await c.query(
        "DELETE FROM sessions WHERE digest=$1 RETURNING workspace_id,member_id",
        [digest(req.cookies[cookie] || "")],
      );
      if (record)
        await audit(
          c,
          req.id,
          record.workspace_id,
          record.member_id,
          "login.ended",
          record.member_id,
        );
    });
    res.clearCookie(cookie, { path: "/" });
    return res.code(204).send();
  });

  app.get("/v1/admin/members", async (req) => {
    const user = await actor(db, req, ["admin"]);
    return (
      await db.query(
        "SELECT id,name,email,role,active FROM members WHERE workspace_id=$1 AND channel IS NULL AND service_id IS NULL ORDER BY name,id",
        [user.workspace_id],
      )
    ).rows;
  });
  app.post("/v1/admin/members", async (req, res) => {
    const user = await actor(db, req, ["admin"]);
    const input = z
      .object({
        email,
        name: z.string().trim().min(1).max(100),
        role: z.enum(["agent", "requester"]),
      })
      .strict()
      .parse(req.body);
    const created = await tx(db, async (c) => {
      const {
        rows: [member],
      } = await c.query(
        `INSERT INTO members(workspace_id,email,name,role)
    VALUES ($1,$2,$3,$4)
    ON CONFLICT (workspace_id,email) DO UPDATE SET active=true,name=EXCLUDED.name
    WHERE members.channel IS NULL AND members.service_id IS NULL AND NOT members.active AND members.role=EXCLUDED.role RETURNING id,name,role`,
        [user.workspace_id, input.email, input.name, input.role],
      );
      if (!member) throw new Problem(409, "Membership already exists");
      await audit(
        c,
        req.id,
        user.workspace_id,
        user.id,
        "membership.invited",
        member.id,
      );
      const mail = await challenge(c, req.id, user.workspace, input.email);
      return { member, mail };
    });
    if (created.mail) await deliver(created.mail);
    return res.code(201).send(created.member);
  });
  app.delete("/v1/admin/members/:id", async (req, res) => {
    const user = await actor(db, req, ["admin"]);
    const parsed = z.object({ id: z.uuid() }).safeParse(req.params);
    if (!parsed.success) return missing();
    const keys = [user.workspace_id, parsed.data.id];
    await tx(db, async (c) => {
      await rosterLock(c, user.workspace_id, true);
      const changed = await c.query(
        "UPDATE members SET active=false,notify_assignments=false,notify_replies=false WHERE workspace_id=$1 AND id=$2 AND active AND role<>'admin'",
        keys,
      );
      if (!changed.rowCount) missing();
      await releaseMember({ c, user, trace: req.id }, keys[1]);
      await leaveGroups({ c, user, trace: req.id }, keys[1]);
      await revokeLinks({ c, user, trace: req.id }, keys[1]);
      await audit(
        c,
        req.id,
        user.workspace_id,
        user.id,
        "membership.removed",
        keys[1],
      );
      await c.query(
        "DELETE FROM sessions WHERE workspace_id=$1 AND member_id=$2",
        keys,
      );
      await c.query(
        "DELETE FROM login_challenges WHERE workspace_id=$1 AND member_id=$2",
        keys,
      );
    });
    return res.code(204).send();
  });
}
