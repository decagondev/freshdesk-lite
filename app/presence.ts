import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { command } from "./commands.ts";
import { ticketId } from "./lifecycle.ts";
import { missing } from "./http.ts";

const pulse = z.strictObject({
  tab: z.uuid(),
  sequence: z.number().int().positive(),
  state: z.enum(["viewing", "composing", "away"]),
});
type Hint = z.infer<typeof pulse> & {
  member: string;
  workspace: string;
  ticket: string;
  until: number;
};

export function presence(
  app: FastifyInstance,
  db: Pool,
  now: () => number = Date.now,
) {
  // Volatile hints belong to this local service only. No draft, session or receipt storage.
  const hints = new Map<string, Hint>();
  function prune() {
    const at = now();
    for (const [key, h] of hints) if (h.until <= at) hints.delete(key);
  }
  const timer = setInterval(prune, 18000);
  timer.unref();
  app.addHook("onClose", async () => {
    clearInterval(timer);
    hints.clear();
  });
  const path = "/v1/admin/presence";
  app.get(path, async (req) => {
    const u = await actor(db, req, ["admin"]);
    return (
      await db.query(
        "SELECT presence_enabled AS enabled FROM workspaces WHERE id=$1",
        [u.workspace_id],
      )
    ).rows[0];
  });
  app.post(path, async (req) => {
    const data = z.strictObject({ enabled: z.boolean() }).parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "presence.configure",
      data,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        await c.query("UPDATE workspaces SET presence_enabled=$2 WHERE id=$1", [
          w,
          data.enabled,
        ]);
        for (const [k, h] of hints) if (h.workspace === w) hints.delete(k);
        await audit(
          c,
          trace,
          w,
          user.id,
          data.enabled ? "presence.enabled" : "presence.disabled",
          w,
        );
        return data;
      },
    );
  });
  app.post(
    "/v1/agent/tickets/:id/presence",
    { bodyLimit: 512 },
    async (req) => {
      const u = await actor(db, req, ["admin", "agent"]);
      const workspace = u.workspace_id,
        ticket = ticketId(req.params);
      const input = pulse.parse(req.body);
      const key = [workspace, ticket, u.id, input.tab].join("/");
      prune();
      const candidates = [...hints.values()].filter(
        (h) =>
          h.workspace === workspace &&
          h.ticket === ticket &&
          h.member !== u.id &&
          h.state !== "away",
      );
      const {
        rows: [access],
      } = await db.query(
        `SELECT w.presence_enabled,
 (SELECT coalesce(json_agg(json_build_object('id',m.id,'name',m.name) ORDER BY m.name,m.id),'[]')
 FROM members m WHERE m.workspace_id=w.id AND m.id=ANY($4::uuid[])
 AND staff_can_read(w.id,m.id,t.group_id,t.assignee_id)) AS peers
 FROM tickets t JOIN workspaces w ON t.workspace_id=w.id WHERE w.id=$1 AND t.id=$2 AND t.status<>'closed'
 AND staff_can_read(w.id,$3,t.group_id,t.assignee_id)`,
        [workspace, ticket, u.id, candidates.map((h) => h.member)],
      );
      if (!access || !access.presence_enabled) {
        hints.delete(key);
        missing();
      }
      const previous = hints.get(key);
      if (!previous || input.sequence > previous.sequence) {
        if (hints.size >= 4096 && !previous)
          hints.delete(hints.keys().next().value!);
        hints.set(key, {
          ...input,
          workspace,
          ticket,
          member: u.id,
          until: now() + 18000,
        });
      }
      const peers: { name: string; state: string }[] = [];
      for (const member of access.peers) {
        const active = candidates.filter(
          (h) => h.member === member.id && h.until > now(),
        );
        if (active.length)
          peers.push({
            name: member.name,
            state: active.some((h) => h.state === "composing")
              ? "composing"
              : "viewing",
          });
      }
      return { peers };
    },
  );
}
