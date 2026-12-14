import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { rosterLock } from "./assignment.ts";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { command, type Command } from "./commands.ts";
import { Problem, missing } from "./http.ts";
import { createTicket, postMessage } from "./tickets.ts";

export const callInput = z
  .object({
    outcome: z.enum(["answered", "missed", "voicemail"]),
    reference: z.number().int().min(1).max(2147483647).nullable(),
    confirmed: z.boolean(),
    phone: z
      .string()
      .trim()
      .regex(/^[+0-9() .-]{3,32}$/)
      .regex(/[0-9]/)
      .nullable(),
    callback: z.iso.datetime().nullable(),
    summary: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .refine((x) => !x.includes("\0")),
  })
  .strict()
  .refine((x) => (x.reference !== null) === x.confirmed);

export async function recordCall(
  ctx: Command,
  input: z.infer<typeof callInput>,
) {
  const { c, user, trace } = ctx,
    w = user.workspace_id;
  let ticket: string;
  if (input.reference) {
    const {
      rows: [match],
    } = await c.query(
      "SELECT id FROM tickets WHERE workspace_id=$1 AND number=$2",
      [w, input.reference],
    );
    if (!match) missing();
    ticket = match.id;
  } else {
    // A number may be shared or withheld. It never selects a requester.
    const {
      rows: [caller],
    } = await c.query(
      `INSERT INTO members(workspace_id,email,name,role,active,channel,channel_address)
 VALUES($1,$2,'Unknown caller','requester',false,'phone',$3) RETURNING id,name,role,workspace_id`,
      [w, randomUUID() + "@channel.invalid", randomUUID()],
    );
    const request = await createTicket(
      { ...ctx, user: caller },
      {
        subject: "Phone enquiry",
        body: "Unlinked phone enquiry. Staff review required.",
      },
      null,
      "phone",
    );
    ticket = request.id;
  }
  const note = await postMessage(
    ctx,
    ticket,
    "Call · " + input.outcome + "\n" + input.summary,
    true,
  );
  if (!("message_id" in note)) throw Error("Private summary required");
  const {
    rows: [entry],
  } = await c.query(
    `INSERT INTO call_entries(workspace_id,ticket_id,message_id,agent_id,outcome,confirmed,phone,callback_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [
      w,
      ticket,
      note.message_id,
      user.id,
      input.outcome,
      input.confirmed,
      input.phone,
      input.callback,
    ],
  );
  await audit(c, trace, w, user.id, "call.logged", entry.id);
  return { id: entry.id, ticket, number: note.number };
}
export function calls(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/calls";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    const { rows } = await db.query(
      `SELECT e.id,e.ticket_id,t.number,e.outcome,e.confirmed,e.phone,e.callback_at,e.completed_at,e.logged_at,v.provider_call,v.state AS provider_state
 FROM call_entries e JOIN tickets t ON (e.workspace_id,e.ticket_id)=(t.workspace_id,t.id)
 LEFT JOIN voice_calls v ON (v.workspace_id,v.entry_id)=(e.workspace_id,e.id)
 WHERE e.workspace_id=$1 AND staff_can_read(t.workspace_id,$2,t.group_id,t.assignee_id) ORDER BY (e.callback_at IS NOT NULL AND e.completed_at IS NULL) DESC,
 CASE WHEN e.completed_at IS NULL THEN e.callback_at END ASC,e.logged_at DESC LIMIT 100`,
      [user.workspace_id, user.id],
    );
    return rows;
  });
  app.post(path, async (req) => {
    const input = callInput.parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "call.log",
      input,
      (ctx) => recordCall(ctx, input),
      async ({ c, user }) => {
        await rosterLock(c, user.workspace_id, false);
        if (!input.reference) {
          if (user.staff_scope !== "workspace")
            throw new Problem(403, "Confirm a visible ticket number.");
          return;
        }
        if (
          !(
            await c.query(
              "SELECT 1 FROM tickets WHERE workspace_id=$1 AND number=$2 AND staff_can_read(workspace_id,$3,group_id,assignee_id)",
              [user.workspace_id, input.reference, user.id],
            )
          ).rowCount
        )
          missing();
      },
    );
  });
  app.post(path + "/complete", async (req) => {
    const input = z.object({ id: z.uuid() }).strict().parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "call.complete",
      input,
      async ({ c, user, trace }) => {
        const changed = await c.query(
          "UPDATE call_entries SET completed_at=now(),completed_by=$3 WHERE workspace_id=$1 AND id=$2 AND callback_at IS NOT NULL AND completed_at IS NULL AND EXISTS(SELECT 1 FROM tickets t WHERE t.workspace_id=$1 AND t.id=call_entries.ticket_id AND staff_can_read(t.workspace_id,$3,t.group_id,t.assignee_id))",
          [user.workspace_id, input.id, user.id],
        );
        if (!changed.rowCount)
          throw new Problem(409, "No pending callback found.");
        await audit(
          c,
          trace,
          user.workspace_id,
          user.id,
          "call.completed",
          input.id,
        );
        return { completed: true };
      },
      async ({ c, user }) => {
        await rosterLock(c, user.workspace_id, false);
        if (
          !(
            await c.query(
              `SELECT 1 FROM call_entries e JOIN tickets t ON (t.workspace_id,t.id)=(e.workspace_id,e.ticket_id)
 WHERE e.workspace_id=$1 AND e.id=$2 AND staff_can_read(t.workspace_id,$3,t.group_id,t.assignee_id)`,
              [user.workspace_id, input.id, user.id],
            )
          ).rowCount
        )
          throw new Problem(409, "No pending callback found.");
      },
    );
  });
}
