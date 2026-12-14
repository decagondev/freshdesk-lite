import type { Pool, PoolClient } from "pg";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { actor } from "../identity.ts";
import { command } from "../commands.ts";
import { audit } from "../audit.ts";
import { Problem } from "../http.ts";
import { type Ticket } from "../lifecycle.ts";
import { schedule } from "./queue.ts";

const kinds = ["remind", "close"] as const;
const rule = z.strictObject({
  kind: z.enum(kinds),
  revision: z.number().int().nonnegative(),
  enabled: z.boolean(),
  hours: z.number().int().min(1).max(2160),
});
type Rule = z.infer<typeof rule> & { actor_id?: string };
export function dueAt(from: Date, hours: number) {
  return new Date(from.getTime() + hours * 3600000);
}
export async function current(
  c: PoolClient | Pool,
  w: string,
  kind: Rule["kind"],
): Promise<Rule> {
  const {
    rows: [saved],
  } = await c.query<Rule>(
    "SELECT kind,revision,enabled,hours,actor_id FROM waiting_rules WHERE workspace_id=$1 AND kind=$2 ORDER BY revision DESC LIMIT 1",
    [w, kind],
  );
  return (
    saved ?? {
      kind,
      revision: 0,
      enabled: false,
      hours: kind === "remind" ? 48 : 96,
    }
  );
}
export async function planWaiting(
  c: PoolClient,
  w: string,
  t: Pick<Ticket, "id" | "status" | "version">,
  from = new Date(),
) {
  const kind =
    t.status === "pending"
      ? "remind"
      : t.status === "resolved"
        ? "close"
        : null;
  if (!kind) return;
  const p = await current(c, w, kind);
  if (!p.enabled) return;
  return schedule(c, {
    workspace_id: w,
    ticket_id: t.id,
    expected_version: t.version,
    kind,
    revision: p.revision,
    due_at: dueAt(from, p.hours),
    operation_key: [kind, t.id, t.version].join(":"),
  });
}
export const reminderFlag = `EXISTS(SELECT 1 FROM delayed_actions j JOIN action_effects e USING(workspace_id,operation_key)
 WHERE j.workspace_id=t.workspace_id AND j.ticket_id=t.id AND j.expected_version=t.version AND j.kind='remind' AND t.status='pending'
 AND j.revision=(SELECT max(revision) FROM waiting_rules WHERE workspace_id=t.workspace_id AND kind='remind')) AS follow_up`;
export function waitingRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/schedule/rules";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]);
    return Promise.all(
      kinds.map((kind) => current(db, user.workspace_id, kind)),
    );
  });
  app.post(path + "/preview", async (req) => {
    await actor(db, req, ["admin"]);
    const { hours, from } = z
      .strictObject({
        hours: z.number().int().min(1).max(2160),
        from: z.iso.datetime(),
      })
      .parse(req.body);
    return { due: dueAt(new Date(from), hours) };
  });
  app.post(path, async (req) => {
    const input = rule.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "waiting.configure",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [w]);
        const previous = await current(c, w, input.kind);
        if (previous.revision !== input.revision)
          throw new Problem(409, "Rule changed. Refresh before saving.");
        const revision = previous.revision + 1;
        await c.query(
          "INSERT INTO waiting_rules(workspace_id,kind,revision,enabled,hours,actor_id) VALUES($1,$2,$3,$4,$5,$6)",
          [w, input.kind, revision, input.enabled, input.hours, user.id],
        );
        await audit(c, trace, w, user.id, "action.rule_" + input.kind, w);
        return { revision };
      },
    );
  });
}
