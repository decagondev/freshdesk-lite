import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { command, type Command } from "./commands.ts";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { tx } from "./database.ts";
import { forms } from "./forms.ts";
import { orderedChoices } from "./dependencies.ts";
import { locked, setProperties, ticketId, type Ticket } from "./lifecycle.ts";
import { Problem, missing } from "./http.ts";
import { unsafe, abstain } from "./evidence.ts";

const toggle = z.strictObject({ enabled: z.boolean() });
const version = z.number().int().positive();
const request = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("preview"), version }),
  z.strictObject({
    action: z.literal("confirm"),
    version,
    id: z.uuid(),
    field: z.uuid(),
    choice: z.string().max(40),
  }),
]);
type Option = { field: string; label: string; choice: string; value: string };
const words = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.join(" ") ?? "";
// Simulated provider receives no history, ticket identifiers or unrestricted schema.
function propose(text: string, options: Option[]) {
  const query = " " + words(text) + " ";
  if (
    /\b(no|not|never|except|instead|without|don t|isn t|either|maybe|unsure)\b/.test(
      query,
    )
  )
    return abstain("uncertain");
  const matches = options.filter((o) => {
    const label = words(o.value);
    return label.length >= 3 && query.includes(" " + label + " ");
  });
  if (matches.length !== 1) return abstain("uncertain");
  const match = matches[0];
  return {
    action: "review" as const,
    ...match,
    explanation:
      "The latest public request mentions “" +
      match.value +
      "”, the only matching choice.",
  };
}
async function classify(ctx: Command, ticket: Ticket) {
  const { c, user } = ctx,
    w = user.workspace_id;
  if (ticket.status === "closed")
    throw new Problem(409, "Closed history is read-only");
  const {
    rows: [desk],
  } = await c.query(
    "SELECT classification_enabled FROM workspaces WHERE id=$1 FOR SHARE",
    [w],
  );
  if (!desk.classification_enabled)
    throw new Problem(409, "Classification is off.");
  const text: string =
    (
      await c.query(
        `SELECT body FROM messages WHERE workspace_id=$1 AND ticket_id=$2 AND visibility='public' AND author_id=$3 ORDER BY seq DESC LIMIT 1`,
        [w, ticket.id, ticket.requester_id],
      )
    ).rows[0]?.body ?? "";
  if (unsafe(ticket.subject) || unsafe(text)) return abstain("restricted");
  if (!text || text.length > 600) return abstain("uncertain");
  const config = await forms(c, w);
  if (!config.types.some((t) => t.id === ticket.type_id && t.active))
    return abstain("uncertain");
  const prior = new Map(
    (
      await c.query(
        "SELECT field_id,value FROM ticket_answers WHERE workspace_id=$1 AND ticket_id=$2",
        [w, ticket.id],
      )
    ).rows.map((r) => [r.field_id, r.value]),
  );
  const choices: Option[] = [];
  for (const f of orderedChoices(
    config.fields.filter((f) => f.type_id === ticket.type_id),
  )) {
    if (!f.active || f.visibility !== "public" || prior.has(f.id)) continue;
    for (const option of f.options) {
      if (
        option.retired ||
        (f.parent_id && prior.get(f.parent_id) !== option.parent)
      )
        continue;
      choices.push({
        field: f.id,
        label: f.label,
        choice: option.key,
        value: option.label,
      });
    }
  }
  const match = propose(text, choices);
  return match.action === "review"
    ? { ...match, formVersion: config.version }
    : match;
}
export function classificationRoutes(app: FastifyInstance, db: Pool) {
  const admin = "/v1/admin/classification";
  app.get(admin, async (req) => {
    const u = await actor(db, req, ["admin"]);
    return (
      await db.query(
        "SELECT classification_enabled AS enabled FROM workspaces WHERE id=$1",
        [u.workspace_id],
      )
    ).rows[0];
  });
  app.post(admin, async (req) => {
    const data = toggle.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "classification.configure",
      data,
      async ({ c, user, trace }) => {
        await c.query(
          "UPDATE workspaces SET classification_enabled=$2 WHERE id=$1",
          [user.workspace_id, data.enabled],
        );
        await audit(
          c,
          trace,
          user.workspace_id,
          user.id,
          data.enabled ? "classification.enabled" : "classification.disabled",
          user.workspace_id,
        );
        return data;
      },
    );
  });
  app.post("/v1/agent/tickets/:id/classification", async (req) => {
    const ticket = ticketId(req.params),
      data = request.parse(req.body);
    if (data.action === "preview")
      return tx(db, async (c) => {
        const user = await actor(c, req, ["agent", "admin"]);
        const ctx = { c, user, trace: req.id };
        const row = await locked(ctx, ticket, data.version);
        const match = await classify(ctx, row);
        if (match.action === "abstain") return match;
        const {
          rows: [saved],
        } = await c.query(
          `INSERT INTO classification_reviews(workspace_id,ticket_id,actor_id,ticket_version,form_version,field_id,choice)
 VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [
            user.workspace_id,
            ticket,
            user.id,
            row.version,
            match.formVersion,
            match.field,
            match.choice,
          ],
        );
        return { ...match, id: saved.id };
      });
    return command(
      db,
      req,
      ["agent", "admin"],
      "classification.confirm",
      { ticket, ...data },
      async (ctx) => {
        const { c, user, trace } = ctx;
        const row = await locked(ctx, ticket, data.version);
        const {
          rows: [saved],
        } = await c.query(
          `SELECT * FROM classification_reviews WHERE workspace_id=$1 AND ticket_id=$2 AND actor_id=$3 AND id=$4 AND created_at>clock_timestamp()-interval '15 minutes'`,
          [user.workspace_id, ticket, user.id, data.id],
        );
        if (!saved) missing();
        const fresh = await classify(ctx, row);
        if (
          fresh.action !== "review" ||
          saved.ticket_version !== row.version ||
          saved.form_version !== fresh.formVersion ||
          saved.field_id !== data.field ||
          saved.choice !== data.choice ||
          fresh.field !== data.field ||
          fresh.choice !== data.choice
        )
          throw new Problem(409, "Choice changed. Request a new suggestion.");
        const changed = await setProperties(ctx, row, {
          form_version: fresh.formVersion,
          answers: { [fresh.field]: fresh.choice },
        });
        await audit(
          c,
          trace,
          user.workspace_id,
          user.id,
          "classification.confirmed",
          data.id,
        );
        return { version: changed.version };
      },
    );
  });
}
