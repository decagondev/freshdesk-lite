import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { actor } from "./identity.ts";
import { eligible, specialist, sampleAnswers } from "./capabilities.ts";
import { priority } from "./lifecycle.ts";
import { Problem } from "./http.ts";
import { command } from "./commands.ts";
import { audit } from "./audit.ts";

const literal = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\0\r\n]+$/);
const address = z.email().max(254).toLowerCase().nullable();
const rule = z
  .object({
    name: literal,
    enabled: z.boolean(),
    mailbox: address,
    contains: literal.nullable(),
    assignee: z.uuid().nullable(),
    priority: priority.nullable(),
    specialist: specialist.optional(),
  })
  .strict()
  .refine(
    (r) =>
      !!r.specialist ||
      (!!(r.contains || r.mailbox) && !!(r.assignee || r.priority)),
  );
export const configuration = z
  .object({ enabled: z.boolean(), rules: z.array(rule).max(20) })
  .strict();
export type Routing = z.infer<typeof configuration>;
type Sample = {
  mailbox: string | null;
  subject: string;
  answers?: Record<string, string>;
};
export function evaluate(config: Routing, sample: Sample) {
  if (!config.enabled) return { reason: "disabled" as const };
  const index = config.rules.findIndex(
    (r) =>
      r.enabled &&
      (!r.specialist ||
        (sample.answers?.[r.specialist.product.field] ===
          r.specialist.product.key &&
          (!r.specialist.module ||
            sample.answers?.[r.specialist.module.field] ===
              r.specialist.module.key))) &&
      (!r.mailbox || r.mailbox === sample.mailbox?.toLowerCase()) &&
      (!r.contains ||
        sample.subject.toLowerCase().includes(r.contains.toLowerCase())),
  );
  if (index < 0) return { reason: "no_match" as const };
  const match = config.rules[index];
  return {
    reason: "matched" as const,
    position: index + 1,
    name: match.name,
    conditions: { mailbox: match.mailbox, contains: match.contains },
    action: { assignee: match.assignee, priority: match.priority },
  };
}
export async function decide(
  db: Pool | PoolClient,
  w: string,
  config: Routing,
  sample: Sample,
  lock = false,
) {
  const decision = evaluate(config, sample);
  if (decision.reason !== "matched") return decision;
  const rule = config.rules[decision.position - 1];
  if (!rule.specialist) return { ...decision, specialist: undefined };
  const target = await eligible(db, w, rule.specialist, rule.assignee, lock);
  if (target.fallback)
    return {
      ...decision,
      reason: "inactive_target" as const,
      specialist: target,
      action: { assignee: null, priority: null },
    };
  return {
    ...decision,
    specialist: target,
    action: { ...decision.action, assignee: target.assignee },
  };
}
export async function currentRouting(db: Pool | PoolClient, w: string) {
  const {
    rows: [row],
  } = await db.query<Routing & { version: number }>(
    "SELECT version,enabled,rules FROM routing_versions WHERE workspace_id=$1 ORDER BY version DESC LIMIT 1",
    [w],
  );
  return row ?? { version: 0, enabled: false, rules: [] };
}
export async function activeStaff(
  db: Pool | PoolClient,
  w: string,
  ids: string[],
  lock = false,
) {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM members WHERE workspace_id=$1 AND active AND role IN ('agent','admin') AND id=ANY($2::uuid[]) ORDER BY id ${lock ? "FOR SHARE" : ""}`,
    [w, ids],
  );
  return rows.length === new Set(ids).size;
}
async function validate(
  db: Pool | PoolClient,
  w: string,
  config: Routing,
  lock = false,
) {
  for (const r of config.rules)
    if (lock && config.enabled && r.enabled && r.specialist) {
      const target = await eligible(db, w, r.specialist, r.assignee, true);
      if (target.fallback)
        throw new Problem(
          422,
          target.fallback + ". Review specialist routing.",
        );
    }
  const ids = config.rules
    .filter((r) => !r.specialist)
    .flatMap((r) => (r.assignee ? [r.assignee] : []));
  if (ids.length && !(await activeStaff(db, w, ids, lock)))
    throw new Problem(
      422,
      "Replace inactive or unknown assignees before publishing.",
    );
}
export function routing(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/routing";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]);
    return currentRouting(db, user.workspace_id);
  });
  app.post(path + "/preview", async (req) => {
    const user = await actor(db, req, ["admin"]);
    const { config, sample } = z
      .object({
        config: configuration,
        sample: z
          .object({
            subject: z.string().trim().min(1).max(160),
            mailbox: address,
            answers: sampleAnswers.optional(),
          })
          .strict(),
      })
      .strict()
      .parse(req.body);
    await validate(db, user.workspace_id, config);
    return decide(db, user.workspace_id, config, sample);
  });
  app.post(path, async (req) => {
    const input = z
      .object({
        version: z.number().int().nonnegative(),
        config: configuration,
      })
      .strict()
      .parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "routing.publish",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [w]);
        const current = await currentRouting(c, w);
        if (input.version !== current.version)
          throw new Problem(409, "Rules changed. Reload before publishing.");
        await validate(c, w, input.config, true);
        const version = current.version + 1;
        await c.query(
          "INSERT INTO routing_versions(workspace_id,version,enabled,rules,author_id) VALUES($1,$2,$3,$4,$5)",
          [
            w,
            version,
            input.config.enabled,
            JSON.stringify(input.config.rules),
            user.id,
          ],
        );
        await audit(c, trace, w, user.id, "routing.published", w);
        return { version };
      },
    );
  });
}
