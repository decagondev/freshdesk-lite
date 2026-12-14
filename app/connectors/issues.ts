import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import type { FastifyInstance } from "fastify";
import { tx } from "../database.ts";
import { actor } from "../identity.ts";
import { command } from "../commands.ts";
import { locked, ticketId } from "../lifecycle.ts";
import { Problem, missing } from "../http.ts";
import { audit } from "../audit.ts";

export const repository = "sandbox/engineering";
const issueUrl = (n: number) => "/v1/agent/sandbox/engineering/issues/" + n;
async function installed(c: PoolClient, w: string) {
  return !!(
    await c.query(
      "SELECT 1 FROM connector_destinations WHERE workspace_id=$1 AND destination='github' AND state='active' FOR SHARE",
      [w],
    )
  ).rowCount;
}
async function lookup(c: PoolClient, w: string, id: string) {
  const {
    rows: [found],
  } = await c.query(
    "SELECT number FROM simulated_issues WHERE workspace_id=$1 AND ticket_id=$2",
    [w, id],
  );
  return found ? issueUrl(found.number) : null;
}
export function issueRoutes(app: FastifyInstance, db: Pool) {
  app.get("/v1/agent/sandbox/engineering/issues/:number", async (req) => {
    const user = await actor(db, req, ["admin", "agent"]);
    const { number } = z
      .object({ number: z.coerce.number().int().positive().max(2147483647) })
      .parse(req.params);
    const {
      rows: [row],
    } = await db.query(
      `SELECT i.number,i.summary FROM simulated_issues i JOIN tickets t ON (t.workspace_id,t.id)=(i.workspace_id,i.ticket_id)
 WHERE i.workspace_id=$1 AND i.number=$2 AND staff_can_read(t.workspace_id,$3,t.group_id,t.assignee_id)`,
      [user.workspace_id, number, user.id],
    );
    if (!row) missing();
    return { simulation: true, repository, ...row };
  });
  app.post("/v1/agent/tickets/:id/escalation", async (req) => {
    const id = ticketId(req.params);
    const input = z
      .discriminatedUnion("action", [
        z
          .object({
            action: z.literal("preview"),
            summary: z
              .string()
              .trim()
              .min(1)
              .max(800)
              .refine((s) => !s.includes("\0")),
          })
          .strict(),
        z.object({ action: z.literal("confirm"), preview: z.uuid() }).strict(),
        z.object({ action: z.literal("reconcile") }).strict(),
      ])
      .parse(req.body);
    return command(
      db,
      req,
      ["admin", "agent"],
      "issue." + id,
      input,
      async (ctx) => {
        const { c, user, trace } = ctx,
          w = user.workspace_id;
        const ticket = await locked(ctx, id);
        const {
          rows: [existing],
        } = await c.query(
          "SELECT * FROM escalations WHERE workspace_id=$1 AND ticket_id=$2 FOR UPDATE",
          [w, id],
        );
        if (input.action === "reconcile") {
          if (existing?.state !== "uncertain")
            throw new Problem(409, "Refresh before checking for an issue.");
          const url = await lookup(c, w, id);
          const state = url ? "linked" : "absent";
          await c.query(
            "UPDATE escalations SET state=$3,issue_url=$4,updated_at=now() WHERE workspace_id=$1 AND ticket_id=$2",
            [w, id, state, url],
          );
          await audit(c, trace, w, user.id, "issue.reconciled", id);
          return { state, url };
        }
        if (existing && !["denied", "absent"].includes(existing.state))
          throw new Problem(
            409,
            "Escalation already recorded. Refresh to review.",
          );
        if (ticket.status === "closed")
          throw new Problem(409, "Closed history is read-only.");
        if (!(await installed(c, w)))
          throw new Problem(
            409,
            "Ask an administrator to enable the simulated installation.",
          );
        if (input.action === "preview") {
          const {
            rows: [row],
          } = await c.query(
            `INSERT INTO issue_previews(workspace_id,ticket_id,agent_id,version,summary)
 VALUES($1,$2,$3,$4,$5) RETURNING id,summary`,
            [w, id, user.id, ticket.version, input.summary],
          );
          return { repository, ...row };
        }
        const reviewed = await c.query(
          `SELECT 1 FROM issue_previews WHERE workspace_id=$1 AND ticket_id=$2 AND agent_id=$3
 AND id=$4 AND version=$5 AND expires_at>now()`,
          [w, id, user.id, input.preview, ticket.version],
        );
        if (!reviewed.rowCount || existing?.preview_id === input.preview)
          throw new Problem(409, "Preview again before confirming.");
        await c.query(
          `INSERT INTO escalations(workspace_id,ticket_id,preview_id,state) VALUES($1,$2,$3,'queued')
 ON CONFLICT(workspace_id,ticket_id) DO UPDATE SET state='queued',preview_id=excluded.preview_id,updated_at=now()`,
          [w, id, input.preview],
        );
        await audit(c, trace, w, user.id, "issue.confirmed", id);
        return { state: "queued" };
      },
    );
  });
}

type Candidate = {
  workspace_id: string;
  ticket_id: string;
  preview_id: string;
  summary: string;
  agent_id: string;
};
export type CreateIssue = (
  candidate: Pick<Candidate, "workspace_id" | "ticket_id" | "summary">,
) => Promise<number | "denied" | "timeout">;
export function simulatedCreate(db: Pool): CreateIssue {
  return async ({ workspace_id: w, ticket_id: id, summary }) => {
    const {
      rows: [issue],
    } = await db.query(
      `INSERT INTO simulated_issues(workspace_id,ticket_id,summary)
 VALUES($1,$2,$3) ON CONFLICT(workspace_id,ticket_id) DO UPDATE SET ticket_id=excluded.ticket_id RETURNING number`,
      [w, id, summary],
    );
    return issue.number;
  };
}
export async function dispatchIssue(
  db: Pool,
  send: CreateIssue = simulatedCreate(db),
) {
  const job = await tx(db, async (c) => {
    const {
      rows: [row],
    } = await c.query<
      Candidate & { state: string }
    >(`SELECT e.*,p.summary,p.agent_id FROM escalations e
 JOIN issue_previews p ON (p.workspace_id,p.id)=(e.workspace_id,e.preview_id)
 WHERE e.state='queued' OR (e.state='sending' AND e.updated_at<now()-interval '1 minute')
 ORDER BY e.updated_at LIMIT 1 FOR UPDATE OF e SKIP LOCKED`);
    if (!row) return null;
    const { workspace_id: w, ticket_id: id } = row;
    const staff = await c.query(
      `SELECT 1 FROM tickets t JOIN members m ON m.workspace_id=t.workspace_id AND m.id=$2
 WHERE t.workspace_id=$1 AND t.id=$3 AND staff_can_read(t.workspace_id,m.id,t.group_id,t.assignee_id) FOR SHARE OF t,m`,
      [w, row.agent_id, id],
    );
    const state =
      row.state === "sending"
        ? "uncertain"
        : staff.rowCount && (await installed(c, w))
          ? "sending"
          : "denied";
    await c.query(
      "UPDATE escalations SET state=$3,updated_at=now() WHERE workspace_id=$1 AND ticket_id=$2",
      [w, id, state],
    );
    if (state === "sending") return row;
    await audit(c, randomUUID(), w, null, "issue." + state, id);
    return state;
  });
  if (!job || typeof job === "string") return job;
  const { workspace_id: w, ticket_id: id } = job;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let result: Awaited<ReturnType<CreateIssue>>;
  try {
    result = await Promise.race([
      send({ workspace_id: w, ticket_id: id, summary: job.summary }),
      new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), 3000);
      }),
    ]);
  } catch {
    result = "timeout";
  } finally {
    clearTimeout(timer);
  }
  const url =
    typeof result === "number" && Number.isSafeInteger(result) && result > 0
      ? issueUrl(result)
      : null;
  const state = url ? "linked" : result === "denied" ? "denied" : "uncertain";
  return tx(db, async (c) => {
    const changed = await c.query(
      `UPDATE escalations SET state=$3,issue_url=$4,updated_at=now()
 WHERE workspace_id=$1 AND ticket_id=$2 AND preview_id=$5 AND state='sending'`,
      [w, id, state, url, job.preview_id],
    );
    if (!changed.rowCount) return "stopped";
    await audit(c, randomUUID(), w, null, "issue." + state, id);
    return state;
  });
}
