import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { audit } from "./audit.ts";
import { casePair, linkReason } from "./case-links.ts";
import { inspectMerge, previewInput } from "./merge-preview.ts";
import { command } from "./commands.ts";
import { Problem } from "./http.ts";
import { ticketId, state } from "./lifecycle.ts";
import { rosterLock } from "./assignment.ts";

const decision = previewInput.extend({
  other_version: z.number().int().positive(),
  reason: linkReason,
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
});
export function mergeRoutes(app: FastifyInstance, db: Pool) {
  app.post("/v1/agent/tickets/:id/merge", async (req) => {
    const id = ticketId(req.params),
      input = decision.parse(req.body);
    let pair: Awaited<ReturnType<typeof casePair>>;
    return command(
      db,
      req,
      ["admin", "agent"],
      "case.merge:" + id,
      input,
      async ({ c, user, trace }) => {
        const review = await inspectMerge(c, user, pair, input);
        if (review.blockers.length || review.fingerprint !== input.fingerprint)
          throw new Problem(
            409,
            "Merge review changed. Preview again before committing.",
          );
        const { source: a, target: b } = pair,
          w = user.workspace_id;
        await c.query(
          `INSERT INTO case_merges(workspace_id,duplicate_id,survivor_id,duplicate_version,survivor_version,actor_id,reason,fingerprint)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            w,
            a.id,
            b.id,
            a.version,
            b.version,
            user.id,
            input.reason,
            input.fingerprint,
          ],
        );
        // Archive in place. This is not a new resolution and must never send a resolution notice.
        const before = state(a);
        const after = {
          ...before,
          status: "closed",
          status_id: null,
          status_label: null,
          status_version: null,
        };
        await c.query(
          `UPDATE tickets SET status='closed',status_id=NULL,status_label=NULL,status_version=NULL,
 version=version+1,updated_at=clock_timestamp() WHERE workspace_id=$1 AND id=$2`,
          [w, a.id],
        );
        await c.query(
          `INSERT INTO ticket_changes(workspace_id,ticket_id,version,actor_id,before_values,after_values)
 VALUES($1,$2,$3,$4,$5,$6)`,
          [w, a.id, a.version + 1, user.id, before, after],
        );
        await c.query(
          "UPDATE surveys SET invalidated_at=clock_timestamp() WHERE workspace_id=$1 AND ticket_id=$2 AND invalidated_at IS NULL",
          [w, a.id],
        );
        // Already leased actions must pass their own ticket version check or recover a committed receipt.
        const retired = await c.query(
          `WITH pending AS (SELECT id FROM delayed_actions WHERE workspace_id=$1 AND ticket_id=$2 AND state='waiting' FOR UPDATE SKIP LOCKED)
 UPDATE delayed_actions j SET state='cancelled' FROM pending WHERE workspace_id=$1 AND j.id=pending.id RETURNING j.id`,
          [w, a.id],
        );
        for (const item of retired.rows)
          await audit(c, trace, w, user.id, "action.cancelled", item.id);
        await audit(c, trace, w, user.id, "case.merged", a.id);
        return { duplicate: a.id, survivor: b.id, number: b.number };
      },
      async ({ c, user }) => {
        if (user.role !== "admin" && user.staff_scope !== "lead")
          throw new Problem(403, "Supervisor access required.");
        await rosterLock(c, user.workspace_id, false);
        pair = await casePair(c, user, id, input.number, "update");
      },
    );
  });
}

// Staff visibility and requester ownership are independent checks on both endpoints.
export function mergeHistory(staff: boolean) {
  return `(SELECT json_agg(json_build_object('id',other.id,'number',other.number,'closed',other.status='closed','survivor',other.id=link.survivor_id
 ${staff ? ",'reason',link.reason,'at',link.decided_at" : ""}) ORDER BY other.number)
 FROM case_merges link JOIN tickets other ON other.workspace_id=link.workspace_id
 AND other.id=CASE WHEN link.duplicate_id=t.id THEN link.survivor_id ELSE link.duplicate_id END
 WHERE link.workspace_id=t.workspace_id AND (link.duplicate_id=t.id OR link.survivor_id=t.id)
 AND ${staff ? "staff_can_read(other.workspace_id,$3,other.group_id,other.assignee_id)" : "other.requester_id=$3"}) AS merges`;
}
