import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Pool } from "pg";
import type { FastifyInstance } from "fastify";
import { actor } from "./identity.ts";
import { tx } from "./database.ts";
import { audit } from "./audit.ts";
import { command } from "./commands.ts";
import { Problem } from "./http.ts";
import { callInput, recordCall } from "./calls.ts";
const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
// Deliberately project just these three fields before touching storage.
const event = z.object({
  call: identifier,
  state: z.enum(["ringing", "missed", "completed"]),
  at: z.iso.datetime(),
});
export async function configureVoice(
  db: Pool,
  workspace: string,
  enabled: boolean,
) {
  return tx(db, async (c) => {
    const {
      rows: [ws],
    } = await c.query(
      "UPDATE workspaces SET voice_enabled=$2 WHERE slug=$1 RETURNING id",
      [workspace, enabled],
    );
    if (!ws) throw new Problem(404, "Unknown workspace");
    await audit(
      c,
      randomUUID(),
      ws.id,
      null,
      enabled ? "voice.enabled" : "voice.disabled",
      ws.id,
    );
  });
}
export async function receiveCall(db: Pool, workspace: string, raw: unknown) {
  const input = event.parse(raw);
  return tx(db, async (c) => {
    const {
      rows: [ws],
    } = await c.query(
      "SELECT id FROM workspaces WHERE slug=$1 AND voice_enabled FOR SHARE",
      [workspace],
    );
    if (!ws) return "disabled";
    const updated = await c.query(
      `INSERT INTO voice_calls(workspace_id,provider_call,state,occurred_at)
 VALUES($1,$2,$3,$4) ON CONFLICT(workspace_id,provider_call) DO UPDATE SET state=excluded.state,occurred_at=excluded.occurred_at
 WHERE (voice_calls.state='ringing' AND excluded.state IN ('missed','completed'))
 OR (voice_calls.state='missed' AND excluded.state='completed')`,
      [ws.id, input.call, input.state, input.at],
    );
    if (!updated.rowCount) return "ignored";
    await audit(c, randomUUID(), ws.id, null, "voice." + input.state, ws.id);
    return input.state;
  });
}
export function voice(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/voice";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    const { rows } = await db.query(
      `SELECT provider_call,occurred_at FROM voice_calls
 WHERE workspace_id=$1 AND state='missed' AND entry_id IS NULL ORDER BY occurred_at,provider_call LIMIT 100`,
      [user.workspace_id],
    );
    return rows;
  });
  app.post(path, async (req) => {
    const input = z
      .object({ call: identifier, accept: z.literal(true), details: callInput })
      .strict()
      .parse(req.body);
    if (input.details.outcome !== "missed" || !input.details.callback)
      throw new Problem(400, "Choose a callback time for a missed call.");
    return command(
      db,
      req,
      ["agent", "admin"],
      "voice.confirm",
      input,
      async (ctx) => {
        const { c, user, trace } = ctx,
          w = user.workspace_id;
        // Use workspace before provider record, consistent with ingestion and the ticket counter.
        await c.query(
          "SELECT id FROM workspaces WHERE id=$1 FOR NO KEY UPDATE",
          [w],
        );
        const found = await c.query(
          "SELECT 1 FROM voice_calls WHERE workspace_id=$1 AND provider_call=$2 AND state='missed' AND entry_id IS NULL FOR UPDATE",
          [w, input.call],
        );
        if (!found.rowCount)
          throw new Problem(
            409,
            "Call is no longer awaiting review. Refresh Calls.",
          );
        const result = await recordCall(ctx, input.details);
        await c.query(
          "UPDATE voice_calls SET entry_id=$3,confirmed_by=$4 WHERE workspace_id=$1 AND provider_call=$2",
          [w, input.call, result.id, user.id],
        );
        await audit(c, trace, w, user.id, "voice.confirmed", result.id);
        return result;
      },
    );
  });
}
