import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { requireTicket } from "./commands.ts";
import { reviewRoutes } from "./review.ts";
import { audit } from "./audit.ts";
import { tx } from "./database.ts";
import { actor } from "./identity.ts";
import { ticketId } from "./lifecycle.ts";
import { retrieve, abstain, unsafe, type Evidence } from "./evidence.ts";

export type Provider = (
  data: Evidence,
  signal: AbortSignal,
) => Promise<unknown>;
export const model = "local-extract-v1";
export const prompt = "single-public-revision-v1";
export const simulated: Provider = async ({ sources }) => ({
  text: sources[0].body,
  sources: [sources[0].id],
});
const schema = z
  .object({ text: z.string().min(1).max(2000), sources: z.tuple([z.uuid()]) })
  .strict();
export function validate(payload: Evidence, raw: unknown) {
  const output = schema.safeParse(raw);
  if (!output.success) return abstain("invalid_response");
  const { text, sources } = output.data;
  const source = payload.sources[0];
  if (
    payload.sources.length !== 1 ||
    source.id !== sources[0] ||
    source.body !== text ||
    unsafe(text)
  )
    return abstain("unsupported");
  return { action: "draft" as const, text, sources, revision: source.revision };
}

export async function candidate(
  input: Evidence,
  provider: Provider,
  ms = 2000,
) {
  if (input.sources.length !== 1) return abstain("ambiguous");
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  try {
    const late = new Promise<never>((_, no) => {
      timer = setTimeout(() => {
        controller.abort();
        no(Error("Timeout"));
      }, ms);
    });
    const raw = await Promise.race([
      late,
      provider(structuredClone(input), controller.signal),
    ]);
    return validate(input, raw);
  } catch {
    return abstain(controller.signal.aborted ? "timeout" : "unavailable");
  } finally {
    clearTimeout(timer);
  }
}

export async function enabled(db: Pool, w: string) {
  return (
    (
      await db.query(
        "SELECT draft_daily_limit>0 AS enabled FROM workspaces WHERE id=$1",
        [w],
      )
    ).rows[0]?.enabled === true
  );
}
export async function generate(
  db: Pool,
  w: string,
  id: string,
  staff: string,
  provider: Provider = simulated,
  timeout = 2000,
) {
  await requireTicket(db, { workspace_id: w, id: staff }, id);
  if (!(await enabled(db, w))) return abstain("disabled");
  const evidence = await retrieve(db, w, id, staff);
  if (evidence.action === "abstain") return evidence;
  const { payload, ticketVersion } = evidence;
  if (payload.sources.length !== 1) return abstain("ambiguous");
  // A failed or uncertain attempt also consumes quota. A concurrent caller cannot overdraw it.
  const spend = await db.query(
    `INSERT INTO draft_spend(workspace_id,day,requests)
 SELECT id,(now() AT TIME ZONE 'UTC')::date,1 FROM workspaces WHERE id=$1 AND draft_daily_limit>0
 ON CONFLICT(workspace_id,day) DO UPDATE SET requests=draft_spend.requests+1
 WHERE draft_spend.requests<(SELECT draft_daily_limit FROM workspaces WHERE id=$1)`,
    [w],
  );
  if (!spend.rowCount) return abstain("budget");
  const output = await candidate(payload, provider, timeout);
  if (output.action === "abstain") return output;
  const current = await retrieve(db, w, id, staff);
  const source = payload.sources[0];
  if (
    current.action !== "evidence" ||
    current.ticketVersion !== ticketVersion ||
    current.payload.sources.length !== 1 ||
    current.payload.sources[0].id !== source.id ||
    current.payload.sources[0].revision !== source.revision ||
    !(await enabled(db, w))
  )
    return abstain("stale");
  return { ...output, model, prompt, ticketVersion, title: source.title };
}

export function draftRoutes(app: FastifyInstance, db: Pool) {
  reviewRoutes(app, db);
  app.post("/v1/agent/tickets/:id/suggestions", async (req) => {
    const u = await actor(db, req, ["agent", "admin"]);
    z.object({}).strict().parse(req.body);
    const ticket = ticketId(req.params);
    const result = await generate(db, u.workspace_id, ticket, u.id);
    return tx(db, async (c) => {
      await requireTicket(c, await actor(c, req, ["agent", "admin"]), ticket);
      if (result.action === "abstain") return result;
      const {
        rows: [record],
      } = await c.query(
        `INSERT INTO suggestion_reviews(workspace_id,actor_id,ticket_id,ticket_version,article_id,revision)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
        [
          u.workspace_id,
          u.id,
          ticket,
          result.ticketVersion,
          result.sources[0],
          result.revision,
        ],
      );
      await audit(
        c,
        req.id,
        u.workspace_id,
        u.id,
        "suggestion.generated",
        record.id,
      );
      return { ...result, id: record.id };
    });
  });
}
