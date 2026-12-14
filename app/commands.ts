import { createHash } from "node:crypto";
import type { PoolClient, Pool } from "pg";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import { tx } from "./database.ts";
import { actor, type Actor, type Role } from "./identity.ts";
import { rosterLock } from "./assignment.ts";
import { missing, Problem } from "./http.ts";

export type Command = { c: PoolClient; user: Actor; trace: string };
export async function requireTicket(
  c: Pool | PoolClient,
  user: Pick<Actor, "workspace_id" | "id">,
  ticket: string,
) {
  if (
    !(
      await c.query(
        "SELECT 1 FROM tickets WHERE workspace_id=$1 AND id=$2 AND staff_can_read(workspace_id,$3,group_id,assignee_id)",
        [user.workspace_id, ticket, user.id],
      )
    ).rowCount
  )
    missing();
}
export async function command<T>(
  db: Pool,
  req: FastifyRequest,
  roles: Role[],
  operation: string,
  input: unknown,
  work: (context: Command) => Promise<T>,
  authorize?: (context: Command) => Promise<void>,
): Promise<T> {
  return tx(db, async (c) => {
    const user = await actor(c, req, roles);
    const key = z
      .string()
      .regex(/^[a-zA-Z0-9_.:-]{1,128}$/)
      .parse(req.headers["idempotency-key"]);
    const scope = [user.workspace_id, user.id, operation, key];
    // Serialise only matching retries. The receipt is visible after the winning transaction commits.
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      JSON.stringify(scope),
    ]);
    // Recheck after waiting for a previous attempt and before exposing a receipt.
    const context = { c, user, trace: req.id };
    if (
      user.role === "agent" &&
      req.routeOptions.url?.startsWith("/v1/agent/tickets/")
    ) {
      await rosterLock(c, user.workspace_id, false);
      const params = req.params as { id?: string; ticket?: string };
      await requireTicket(c, user, params.id ?? params.ticket ?? missing());
    }
    await authorize?.(context);
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(input))
      .digest("hex");
    const {
      rows: [saved],
    } = await c.query(
      `SELECT fingerprint,response FROM receipts
    WHERE workspace_id=$1 AND actor_id=$2 AND operation=$3 AND request_key=$4`,
      scope,
    );
    if (saved) {
      if (saved.fingerprint !== fingerprint)
        throw new Problem(409, "Request key already used with different input");
      return saved.response;
    }
    const result = await work(context);
    await c.query(
      `INSERT INTO receipts(workspace_id,actor_id,operation,request_key,fingerprint,response)
    VALUES ($1,$2,$3,$4,$5,$6)`,
      [...scope, fingerprint, JSON.stringify(result)],
    );
    return result;
  });
}
