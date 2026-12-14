import { z } from "zod";
import type { PoolClient, Pool } from "pg";
import { Problem } from "../http.ts";

const duration = z.number().int().min(1).max(43200);
const targets = z.strictObject({
  first: duration,
  next: duration,
  resolution: duration,
});
const matching = z.enum(["low", "normal", "high", "urgent"]);
const company = z.uuid().toLowerCase().nullable();
export const sample = z.strictObject({
  company_id: company,
  priority: matching,
});
const override = z.strictObject({
  company_id: company,
  priority: matching.nullable(),
  targets,
  enabled: z.boolean(),
});
export const policy = z.strictObject({
  revision: z.number().int().nonnegative(),
  enabled: z.boolean(),
  defaults: targets,
  overrides: z.array(override).max(100),
  pauses: z
    .array(z.union([z.literal("pending"), z.uuid().toLowerCase()]))
    .max(80)
    .optional(),
});
export type Policy = z.infer<typeof policy>;
type Sample = z.infer<typeof sample>;
export function selectTargets(config: Policy, item: Sample) {
  if (!config.enabled) return null;
  let score = 0,
    chosen = config.defaults;
  for (const rule of config.overrides) {
    if (
      !rule.enabled ||
      (rule.company_id && rule.company_id !== item.company_id) ||
      (rule.priority && rule.priority !== item.priority)
    )
      continue;
    const rank = (rule.company_id ? 2 : 0) + (rule.priority ? 1 : 0);
    if (rank > score) {
      score = rank;
      chosen = rule.targets;
    }
  }
  return {
    policy_revision: config.revision,
    reason: ["default", "priority", "company", "company_priority"][score],
    targets: chosen,
  };
}
export async function checkPolicy(
  c: Pool | PoolClient,
  w: string,
  config: Policy,
  example?: Sample,
) {
  const pauses = config.pauses ?? [];
  if (new Set(pauses).size !== pauses.length)
    throw new Problem(400, "Choose each pause status once.");
  const custom = pauses.filter((id) => id !== "pending");
  if (
    custom.length &&
    (
      await c.query(
        "SELECT id FROM desk_statuses WHERE workspace_id=$1 AND id=ANY($2::uuid[]) AND active AND state='pending'",
        [w, custom],
      )
    ).rowCount !== custom.length
  )
    throw new Problem(422, "Use active waiting statuses from this workspace.");
  const unique = new Set<string>(),
    ids = new Set<string>();
  if (example?.company_id) ids.add(example.company_id);
  for (const rule of config.overrides) {
    if (!rule.company_id && !rule.priority)
      throw new Problem(400, "Choose a company or priority for each override.");
    const key = JSON.stringify([rule.company_id, rule.priority]);
    if (unique.has(key))
      throw new Problem(400, "Use each company and priority combination once.");
    unique.add(key);
    if (rule.company_id) ids.add(rule.company_id);
  }
  if (
    ids.size &&
    (
      await c.query(
        "SELECT id FROM companies WHERE workspace_id=$1 AND id=ANY($2::uuid[])",
        [w, [...ids]],
      )
    ).rowCount !== ids.size
  )
    throw new Problem(422, "Choose companies from this workspace.");
}
export async function currentPolicy(c: Pool | PoolClient, w: string) {
  const {
    rows: [p],
  } = await c.query<Policy>(
    "SELECT revision,enabled,defaults,overrides,pauses FROM service_policies WHERE workspace_id=$1 ORDER BY revision DESC LIMIT 1",
    [w],
  );
  return (
    p ?? {
      revision: 0,
      enabled: false,
      defaults: { first: 120, next: 60, resolution: 480 },
      overrides: [],
    }
  );
}
export async function pinTargets(
  c: PoolClient,
  w: string,
  ticket: string,
  version: number,
) {
  const {
    rows: [row],
  } = await c.query(
    `SELECT t.priority,t.company_id,cal.revision AS calendar_revision,p.*
 FROM tickets t CROSS JOIN (SELECT revision,enabled,defaults,overrides FROM service_policies WHERE workspace_id=$1 ORDER BY revision DESC LIMIT 1)p
 CROSS JOIN (SELECT revision,enabled FROM service_calendars WHERE workspace_id=$1 ORDER BY revision DESC LIMIT 1)cal
 WHERE t.workspace_id=$1 AND t.id=$2 AND t.version=$3 AND cal.enabled AND p.enabled`,
    [w, ticket, version],
  );
  if (!row) return;
  const selected = selectTargets(row, row)!;
  await c.query(
    `INSERT INTO service_selections(workspace_id,ticket_id,version,policy_revision,calendar_revision,priority,company_id,reason,targets)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
    [
      w,
      ticket,
      version,
      selected.policy_revision,
      row.calendar_revision,
      row.priority,
      row.company_id,
      selected.reason,
      selected.targets,
    ],
  );
}
