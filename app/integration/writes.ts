import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { audit } from "../audit.ts";
import { command } from "../commands.ts";
import { missing, Problem } from "../http.ts";
import {
  checkVersion,
  locked,
  matchVersion,
  ticketId,
  type Ticket,
} from "../lifecycle.ts";
import { appendMessage, body, postMessage } from "../tickets.ts";
import { servicePath, withClient, type ClientContext } from "./clients.ts";
import { currentGrant } from "./proposals.ts";

const target = z.strictObject({
  source: z.enum(["portal", "email"]),
  requester: z.uuid(),
  to: z.string(),
  from: z.string().nullable(),
  mailbox: z.string().nullable(),
});
const decision = z.strictObject({
  id: z.uuid(),
  action: z.enum(["approve", "decline"]),
  body: z.string().max(10000),
  audience: target,
});
async function destination(c: PoolClient, t: Ticket) {
  if (t.source !== "portal" && t.source !== "email")
    throw new Problem(409, "Use the native channel for this reply.");
  const {
    rows: [person],
  } = await c.query(
    `SELECT coalesce(channel_address,email) AS address FROM members
 WHERE workspace_id=$1 AND id=$2 AND role='requester' AND
 (CASE WHEN $3::text IS NULL THEN active AND channel IS NULL ELSE channel='email:'||$3 END) FOR SHARE`,
    [t.workspace_id, t.requester_id, t.mailbox],
  );
  if (!person) throw new Problem(409, "Requester unavailable.");
  let from = null;
  if (t.source === "email") {
    const {
      rows: [box],
    } = await c.query(
      "SELECT sender FROM mailboxes WHERE workspace_id=$1 AND address=$2 AND active FOR SHARE",
      [t.workspace_id, t.mailbox],
    );
    if (!box) throw new Problem(409, "Mailbox unavailable.");
    from = box.sender;
  }
  return target.parse({
    source: t.source,
    requester: t.requester_id,
    to: person.address,
    from,
    mailbox: t.mailbox,
  });
}
async function owned({ client, c }: ClientContext, id: string) {
  const {
    rows: [ticket],
  } = await c.query<Ticket>(
    "SELECT * FROM tickets WHERE workspace_id=$1 AND id=$2 AND ($3::uuid IS NULL OR group_id=$3) FOR UPDATE",
    [client.workspace_id, id, client.group_id],
  );
  return ticket ?? missing();
}
async function noteAuthor({ client, c }: ClientContext) {
  const {
    rows: [author],
  } = await c.query(
    `INSERT INTO members(workspace_id,email,name,role,active,staff_scope,service_id)
 SELECT workspace_id,'integration:'||id,'Integration · '||label,'agent',false,'restricted',id FROM integration_clients
 WHERE workspace_id=$1 AND id=$2 ON CONFLICT(workspace_id,service_id) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
    [client.workspace_id, client.id],
  );
  return author.id as string;
}
export function writeRoutes(app: FastifyInstance, db: Pool) {
  const path = servicePath + "/tickets/:id/";
  for (const kind of ["note", "reply"] as const) {
    app.post(
      path + (kind === "note" ? "notes" : "proposals"),
      async (req, res) => {
        const receipt = await withClient(db, req, kind, async (ctx) => {
          const { client, c, trace } = ctx;
          const w = client.workspace_id;
          const ticket = ticketId(req.params);
          const version = matchVersion(req.headers["if-match"]);
          const key = z
            .string()
            .regex(/^[a-zA-Z0-9_.:-]{1,128}$/)
            .parse(req.headers["idempotency-key"]);
          const { body: text } = z.strictObject({ body }).parse(req.body);
          const fingerprint = createHash("sha256")
            .update(JSON.stringify([kind, ticket, version, text]))
            .digest("hex");
          // withClient serialises each client's writes. A move out of scope denies even a receipt.
          const row = await owned(ctx, ticket);
          const {
            rows: [existing],
          } = await c.query(
            "SELECT fingerprint,receipt FROM service_commands WHERE workspace_id=$1 AND client_id=$2 AND request_key=$3",
            [w, client.id, key],
          );
          if (existing) {
            if (existing.fingerprint !== fingerprint)
              throw new Problem(
                409,
                "Request key already used with different input.",
              );
            return existing.receipt;
          }
          checkVersion(row, version);
          if (row.status === "closed")
            throw new Problem(409, "Closed history is read-only.");
          const id = randomUUID();
          const note = kind === "note";
          const message = note
            ? await appendMessage(
                c,
                trace,
                w,
                ticket,
                await noteAuthor(ctx),
                text,
                true,
              )
            : null;
          const audience = note ? null : await destination(c, row);
          const state = note ? "noted" : "pending";
          const result = {
            id,
            state,
            ticket_id: ticket,
            version: message?.changed.version ?? version,
            ...(message ? { message_id: message.msg.id } : {}),
          };
          await c.query(
            `INSERT INTO service_commands(workspace_id,client_id,client_version,id,ticket_id,ticket_version,request_key,fingerprint,receipt,proposal,audience,state,message_id)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
            [
              w,
              client.id,
              client.version,
              id,
              ticket,
              version,
              key,
              fingerprint,
              result,
              note ? null : text,
              audience,
              state,
              message?.msg.id ?? null,
            ],
          );
          await audit(
            c,
            trace,
            w,
            null,
            note ? "integration.noted" : "integration.proposed",
            id,
          );
          return result;
        });
        return res.code(kind === "note" ? 201 : 202).send(receipt);
      },
    );
  }
  app.get(path + "proposals/:proposal", async (req) =>
    withClient(db, req, "reply", async (ctx) => {
      const { id, proposal } = z
        .object({ id: z.uuid(), proposal: z.uuid() })
        .parse(req.params);
      const t = await owned(ctx, id);
      const {
        rows: [item],
      } = await ctx.c.query(
        `SELECT id,message_id,CASE WHEN state='pending' AND
 (ticket_version<>$5 OR client_version<>$6 OR created_at<=clock_timestamp()-interval '1 day') THEN 'stale' ELSE state END AS state
 FROM service_commands WHERE workspace_id=$1 AND client_id=$2 AND id=$3 AND ticket_id=$4 AND state<>'noted'`,
        [
          t.workspace_id,
          ctx.client.id,
          proposal,
          id,
          t.version,
          ctx.client.version,
        ],
      );
      return item ?? missing();
    }),
  );
  app.post("/v1/agent/tickets/:id/proposals", async (req) => {
    const ticket = ticketId(req.params);
    const version = matchVersion(req.headers["if-match"]);
    const input = decision.parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "integration.review",
      { ticket, version, input },
      async (ctx) => {
        const { c, user, trace } = ctx;
        const w = user.workspace_id;
        const row = await locked(ctx, ticket, version);
        const {
          rows: [proposal],
        } = await c.query(
          `SELECT p.proposal,p.audience FROM service_commands p
 JOIN integration_clients i ON (p.workspace_id,p.client_id)=(i.workspace_id,i.id)
 JOIN tickets t ON (p.workspace_id,p.ticket_id)=(t.workspace_id,t.id)
 WHERE p.workspace_id=$1 AND p.ticket_id=$2 AND p.id=$3 AND p.ticket_version=$4 AND p.state='pending'
 AND p.created_at>clock_timestamp()-interval '1 day' AND ${currentGrant} FOR UPDATE OF p`,
          [w, ticket, input.id, version],
        );
        if (
          !proposal ||
          proposal.proposal !== input.body ||
          !isDeepStrictEqual(proposal.audience, input.audience)
        )
          throw new Problem(409, "Review the current proposal.");
        let message = null;
        const approved = input.action === "approve";
        if (approved) {
          if (!isDeepStrictEqual(await destination(c, row), input.audience))
            throw new Problem(
              409,
              "Recipient or sender changed. Request a new proposal.",
            );
          message = await postMessage(ctx, ticket, input.body, false, version);
        }
        const state = approved ? "approved" : "declined";
        const message_id =
          message && "message_id" in message ? message.message_id : null;
        if (approved && !message_id)
          throw new Problem(409, "Review delivery status.");
        await c.query(
          `UPDATE service_commands SET proposal=NULL,reviewer_id=$3,state=$4,message_id=$5,reviewed_at=clock_timestamp()
 WHERE workspace_id=$1 AND id=$2`,
          [w, input.id, user.id, state, message_id],
        );
        await audit(c, trace, w, user.id, "integration." + state, input.id);
        return { id: input.id, state, message_id };
      },
      async (ctx) => {
        const { c, user } = ctx;
        // Lock in the service writer's order before the ticket. Recheck both grants on a lost-response retry.
        const found = await c.query(
          `SELECT 1 FROM service_commands p JOIN integration_clients i ON (p.workspace_id,p.client_id)=(i.workspace_id,i.id)
 JOIN tickets t ON (t.workspace_id,t.id)=(p.workspace_id,p.ticket_id)
 WHERE p.workspace_id=$1 AND p.ticket_id=$2 AND p.id=$3 AND p.state<>'noted' AND ${currentGrant} FOR SHARE OF i`,
          [user.workspace_id, ticket, input.id],
        );
        if (!found.rowCount) missing();
        await locked(ctx, ticket);
      },
    );
  });
}
