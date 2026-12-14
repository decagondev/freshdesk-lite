import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { tx } from "../database.ts";
import { audit } from "../audit.ts";
import { Problem } from "../http.ts";
import { rosterLock } from "../assignment.ts";
import type { Ticket } from "../lifecycle.ts";

type Action = {
  workspace_id: string;
  ticket_id: string;
  expected_version: number;
  operation_key: string;
  kind: string;
  revision: number;
  due_at: Date;
};
type Lease = Action & {
  id: string;
  lease_id: string;
  lease_until: Date;
  attempts: number;
};
export type Effect = (
  c: PoolClient,
  lease: Lease,
  ticket: Ticket,
  at: Date,
) => Promise<"applied" | "cancelled">;
const clock = () => new Date();

export async function schedule(c: PoolClient, a: Action) {
  const {
    workspace_id: w,
    ticket_id,
    expected_version,
    operation_key,
    kind,
    revision,
    due_at,
  } = a;
  const {
    rows: [job],
  } = await c.query(
    `INSERT INTO delayed_actions(workspace_id,ticket_id,expected_version,operation_key,kind,revision,due_at)
 VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(workspace_id,operation_key) DO NOTHING RETURNING id`,
    [w, ticket_id, expected_version, operation_key, kind, revision, due_at],
  );
  if (job) {
    await audit(c, randomUUID(), w, null, "action.scheduled", job.id);
    return job.id as string;
  }
  const {
    rows: [existing],
  } = await c.query(
    `SELECT id FROM delayed_actions WHERE workspace_id=$1 AND ticket_id=$2 AND expected_version=$3 AND operation_key=$4 AND kind=$5 AND revision=$6 AND due_at=$7`,
    [w, ticket_id, expected_version, operation_key, kind, revision, due_at],
  );
  if (!existing)
    throw new Problem(
      409,
      "Operation already scheduled with different details.",
    );
  return existing.id as string;
}
async function finish(
  c: PoolClient,
  job: Lease,
  state: "done" | "cancelled" | "failed",
) {
  const w = job.workspace_id;
  const updated = await c.query(
    "UPDATE delayed_actions SET state=$4,lease_id=NULL,lease_until=NULL WHERE workspace_id=$1 AND id=$2 AND lease_id=$3",
    [w, job.id, job.lease_id, state],
  );
  if (!updated.rowCount) return "superseded";
  await audit(c, randomUUID(), w, null, "action." + state, job.id);
  return state;
}
async function accepted(c: PoolClient, job: Lease) {
  return Boolean(
    (
      await c.query(
        "SELECT 1 FROM action_effects WHERE workspace_id=$1 AND operation_key=$2",
        [job.workspace_id, job.operation_key],
      )
    ).rowCount,
  );
}
export async function claim(db: Pool, w: string, now = clock) {
  return tx(db, async (c) => {
    const at = now();
    const {
      rows: [job],
    } = await c.query<Lease>(
      `SELECT j.* FROM delayed_actions j JOIN workspaces w ON w.id=j.workspace_id
  WHERE j.workspace_id=$1 AND NOT w.actions_paused AND j.due_at<=$2 AND
  (j.state='waiting' OR (j.state='leased' AND j.lease_until<=$2))
  ORDER BY j.due_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED FOR SHARE OF w SKIP LOCKED`,
      [w, at],
    );
    if (!job) return null;
    // A committed effect wins even on the last attempt, including when the ticket has since changed.
    if (job.lease_id && (await accepted(c, job)))
      return { state: await finish(c, job, "done") };
    if (job.attempts >= 3) return { state: await finish(c, job, "failed") };
    const {
      rows: [lease],
    } = await c.query<Lease>(
      `UPDATE delayed_actions SET state='leased',attempts=attempts+1,
   lease_id=gen_random_uuid(),lease_until=$3::timestamptz+interval '60 seconds' WHERE workspace_id=$1 AND id=$2 RETURNING *`,
      [w, job.id, at],
    );
    await audit(c, randomUUID(), w, null, "action.leased", job.id);
    return { lease };
  });
}
// The adapter must only write transactional effects or a durable outbox here. Never perform network sends.
export async function applyLease(
  db: Pool,
  lease: Lease,
  effect: Effect,
  now = clock,
) {
  return tx(db, async (c) => {
    const w = lease.workspace_id;
    await rosterLock(c, w, false);
    const {
      rows: [job],
    } = await c.query<Lease & { actions_paused: boolean }>(
      `SELECT j.*,w.actions_paused FROM delayed_actions j JOIN workspaces w ON w.id=j.workspace_id
   WHERE j.workspace_id=$1 AND j.id=$2 AND j.lease_id=$3 FOR UPDATE OF j FOR SHARE OF w`,
      [w, lease.id, lease.lease_id],
    );
    if (!job || job.lease_until <= now()) return "superseded";
    if (await accepted(c, job)) return "accepted";
    if (job.actions_paused) {
      await c.query(
        "UPDATE delayed_actions SET state='waiting',attempts=attempts-1,lease_id=NULL,lease_until=NULL WHERE workspace_id=$1 AND id=$2",
        [w, job.id],
      );
      return "paused";
    }
    const {
      rows: [ticket],
    } = await c.query<Ticket>(
      "SELECT * FROM tickets WHERE workspace_id=$1 AND id=$2 FOR UPDATE",
      [w, job.ticket_id],
    );
    if (job.lease_until <= now()) return "superseded";
    if (
      ticket.version !== job.expected_version ||
      (await effect(c, job, ticket, now())) === "cancelled"
    )
      return finish(c, job, "cancelled");
    await c.query(
      "INSERT INTO action_effects(workspace_id,operation_key,accepted_at) VALUES($1,$2,$3)",
      [w, job.operation_key, now()],
    );
    await audit(c, randomUUID(), w, null, "action.accepted", job.id);
    return "accepted";
  });
}
const probe: Effect = async (_c, job) => {
  if (job.kind !== "probe") throw Error("Unknown scheduled action");
  return "applied";
};
export async function runNext(
  db: Pool,
  w: string,
  effect: Effect = probe,
  now = clock,
) {
  const next = await claim(db, w, now);
  if (!next) return null;
  if (!next.lease) return next.state;
  const job = next.lease;
  const result = await applyLease(
    db,
    job,
    job.kind === "probe" ? probe : effect,
    now,
  );
  if (result !== "accepted") return result;
  return tx(db, (c) => finish(c, job, "done"));
}
