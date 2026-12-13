import type { PoolClient } from "pg";

// Keep the event in the caller's transaction. Do not accept free-form content.
export async function audit(
  c: PoolClient,
  correlation: string,
  workspace: string,
  actorId: string | null,
  event: string,
  target: string,
) {
  await c.query(
    `INSERT INTO audit_events(workspace_id,actor_id,actor_kind,target_id,event,correlation_id)
  VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      workspace,
      actorId,
      actorId ? "member" : "system",
      target,
      event,
      correlation,
    ],
  );
}
