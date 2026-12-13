import {
  properties,
  locked,
  ticketId,
  matchVersion,
  setProperties,
} from "./lifecycle.ts";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { command, type Command } from "./commands.ts";
import { audit } from "./audit.ts";

const body = z
  .string()
  .trim()
  .min(1)
  .max(10000)
  .refine((text) => !text.includes("\0"));
const creation = z
  .object({
    subject: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(/^[^\r\n\0]+$/),
    body,
  })
  .strict();

export async function createTicket(
  { c, user, trace }: Command,
  input: z.infer<typeof creation>,
) {
  const w = user.workspace_id;
  const {
    rows: [ticket],
  } = await c.query(
    `WITH counter AS (
    UPDATE workspaces SET last_ticket=last_ticket+1 WHERE id=$1 RETURNING last_ticket)
   INSERT INTO tickets(workspace_id,number,requester_id,subject)
    SELECT $1,last_ticket,$2,$3 FROM counter RETURNING id,number,version,status`,
    [w, user.id, input.subject],
  );
  await c.query(
    `INSERT INTO messages(workspace_id,ticket_id,author_id,seq,visibility,body)
  VALUES ($1,$2,$3,1,'public',$4)`,
    [w, ticket.id, user.id, input.body],
  );
  await audit(c, trace, w, user.id, "ticket.created", ticket.id);
  return ticket;
}
export function ticketRoutes(app: FastifyInstance, db: Pool) {
  app.patch("/v1/agent/tickets/:id", async (req) => {
    const id = ticketId(req.params);
    const version = matchVersion(req.headers["if-match"]);
    const patch = properties.parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "ticket.update:" + id,
      { version, patch },
      async (ctx) => setProperties(ctx, await locked(ctx, id, version), patch),
    );
  });
  app.post("/v1/me/tickets", async (req, res) => {
    const input = creation.parse(req.body);
    const result = await command(
      db,
      req,
      ["requester"],
      "ticket.create",
      input,
      (ctx) => createTicket(ctx, input),
    );
    return res.code(201).send(result);
  });
}
