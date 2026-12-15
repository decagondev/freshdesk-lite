import {
  properties,
  locked,
  ticketId,
  matchVersion,
  setProperties,
} from "./lifecycle.ts";
import { syncResolution } from "./deadlines/resolution.ts";
import { syncResponses } from "./deadlines/responses.ts";
import { pinTargets } from "./deadlines/targets.ts";
import { grants, linkDocuments, documentIds } from "./files/access.ts";
import type { ObjectStore } from "./files/storage.ts";
import { answers, writeAnswers } from "./answers.ts";
import { checkType } from "./public-form.ts";
import { alertStaff } from "./staff-alerts.ts";
import { notifyCustomer } from "./notifications.ts";
import { rosterLock } from "./assignment.ts";
import { upload, saveImage, type Upload } from "./attachments.ts";
import { enqueueSlack } from "./connectors/slack.ts";
import { enqueueEvents } from "./connectors/events.ts";
import { routeNew } from "./apply-routing.ts";
import { review } from "./review.ts";
import { queueMessage } from "./messaging.ts";
import { audience, approval, copies, type Approval } from "./mail/audience.ts";
import { enqueue } from "./mail/outbox.ts";
import { timelines } from "./timeline.ts";
import { Problem } from "./http.ts";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { command, type Command } from "./commands.ts";
import { audit } from "./audit.ts";

export const body = z
  .string()
  .trim()
  .min(1)
  .max(10000)
  .refine((text) => !text.includes("\0"));
export const creation = z
  .object({
    subject: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(/^[^\r\n\0]+$/),
    body,
    attachment: upload.optional(),
    answers: answers.optional(),
    type_id: z.uuid().optional(),
    form_version: z.number().int().nonnegative().optional(),
  })
  .strict();

export async function createTicket(
  { c, user, trace }: Command,
  input: z.infer<typeof creation>,
  follows: string | null = null,
  source = "portal",
  mailbox: string | null = null,
) {
  const w = user.workspace_id;
  if (input.type_id) await checkType(c, w, input.type_id, input.form_version);
  const {
    rows: [ticket],
  } = await c.query(
    `WITH counter AS (
    UPDATE workspaces SET last_ticket=last_ticket+1 WHERE id=$1 AND ($6::int IS NULL OR form_version=$6) RETURNING last_ticket,default_type_id,form_version)
   INSERT INTO tickets(workspace_id,number,requester_id,subject,follows_id,source,company_id,type_id,form_version,mailbox,group_id)
    SELECT $1,last_ticket,$2,$3,$4,$5,(SELECT company_id FROM contacts WHERE workspace_id=$1 AND author_id=$2),coalesce($7::uuid,default_type_id),NULLIF(form_version,0),$8,(SELECT g.id FROM mailboxes b JOIN support_groups g ON (b.workspace_id,b.group_id)=(g.workspace_id,g.id) WHERE b.workspace_id=$1 AND b.address=$8 AND g.active) FROM counter RETURNING id,number,version,status,type_id`,
    [
      w,
      user.id,
      input.subject,
      follows,
      source,
      input.form_version ?? null,
      input.type_id ?? null,
      mailbox,
    ],
  );
  if (!ticket)
    throw new Problem(
      409,
      "The form has changed. Review the current form before submitting.",
    );
  const { type_id, ...receipt } = ticket;
  if (input.answers)
    await writeAnswers(
      { c, user, trace },
      ticket,
      input.form_version,
      input.answers,
    );
  const {
    rows: [initial],
  } = await c.query(
    `INSERT INTO messages(workspace_id,ticket_id,author_id,seq,visibility,body)
  VALUES ($1,$2,$3,1,'public',$4) RETURNING id`,
    [w, ticket.id, user.id, input.body],
  );
  if (input.attachment) await saveImage(c, w, initial.id, input.attachment);
  await routeNew(c, w, ticket.id);
  await pinTargets(c, w, ticket.id, ticket.version);
  await syncResponses(c, w, ticket.id);
  await syncResolution(c, w, ticket.id);
  await alertStaff({ c, user, trace }, ticket.id, ticket.version, "assigned");
  await notifyCustomer(
    { c, user, trace },
    ticket.id,
    ticket.version,
    "received",
  );
  await enqueueEvents(c, w, ticket.id);
  await enqueueSlack(c, w, ticket.id);
  await audit(c, trace, w, user.id, "ticket.created", ticket.id);
  return receipt;
}
// Both staff and service notes use this after locking, checking scope and matching the ticket version.
export async function appendMessage(
  c: PoolClient,
  trace: string,
  w: string,
  id: string,
  author: string,
  text: string,
  note: boolean,
  reopened?: { version: number; status: string },
) {
  const changed =
    reopened ??
    (
      await c.query(
        `UPDATE tickets SET updated_at=clock_timestamp(),version=version+1
   WHERE workspace_id=$1 AND id=$2 RETURNING version,status`,
        [w, id],
      )
    ).rows[0];
  const {
    rows: [msg],
  } = await c.query(
    `INSERT INTO messages(workspace_id,ticket_id,seq,author_id,visibility,body)
   VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [w, id, changed.version, author, note ? "private" : "public", text],
  );
  await audit(
    c,
    trace,
    w,
    author,
    note ? "message.note" : "message.reply",
    msg.id,
  );
  return { changed, msg };
}
export async function postMessage(
  ctx: Command,
  id: string,
  text: string,
  note: boolean,
  version?: number,
  attachment?: Upload,
  approved?: Approval,
  store?: ObjectStore,
) {
  const { c, user, trace } = ctx;
  const { workspace_id: w } = user;
  let ticket = await locked(ctx, id, version);
  const customer = user.role === "requester";
  if (customer && ticket.status === "closed") {
    const {
      rows: [redirect],
    } = await c.query(
      "SELECT survivor_id FROM case_merges WHERE workspace_id=$1 AND duplicate_id=$2",
      [w, id],
    );
    if (redirect) {
      id = redirect.survivor_id;
      ticket = await locked(ctx, id);
    }
  }
  if (approved && (customer || note || ticket.source !== "email"))
    throw new Problem(409, "Copies require an email reply.");
  if (!note && ticket.source === "phone")
    throw new Problem(409, "Phone requests accept staff notes only.");
  if (note && customer) throw new Problem(403, "Staff only");
  if (ticket.status === "closed") {
    if (!customer) throw new Problem(409, "Closed history is read-only");
    const linked = await createTicket(
      ctx,
      { subject: ticket.subject, body: text, attachment },
      id,
      ticket.source,
      ticket.mailbox,
    );
    return { id: linked.id, number: linked.number, status: linked.status };
  }
  const reopened =
    customer && ticket.status !== "open"
      ? await setProperties(ctx, ticket, { status: "open" })
      : undefined;
  const { changed, msg } = await appendMessage(
    c,
    trace,
    w,
    id,
    user.id,
    text,
    note,
    reopened,
  );
  if (attachment) {
    if (!note && !customer && ticket.source !== "portal")
      throw new Problem(
        409,
        "Files are available in portal replies and private notes only",
      );
    await saveImage(c, w, msg.id, attachment);
  }
  if (!customer && !note && ticket.source === "messaging")
    await queueMessage(ctx, id, ticket.requester_id, msg.id);
  const outbox =
    !customer && !note && ticket.source === "email"
      ? await enqueue(ctx, ticket, msg.id, text, approved, store)
      : null;
  if (customer) await pinTargets(c, w, id, changed.version);
  if (!note) await syncResponses(c, w, id);
  if (customer) await alertStaff(ctx, id, changed.version, "customer_reply");
  if (!customer && !note)
    await notifyCustomer(ctx, id, changed.version, "reply");
  return {
    ...(outbox ? { outbox } : {}),
    id,
    number: ticket.number,
    status: changed.status,
    message_id: msg.id,
    ...(customer ? {} : { version: changed.version }),
  };
}

export function ticketRoutes(
  app: FastifyInstance,
  db: Pool,
  store?: ObjectStore,
) {
  grants(app, db, store);
  timelines(app, db);
  app.post("/v1/agent/tickets/:id/audience", async (req) => {
    const id = ticketId(req.params);
    const version = matchVersion(req.headers["if-match"]);
    const input = z
      .strictObject({
        body,
        cc: copies,
        quote: z.uuid().optional(),
        documents: documentIds.optional(),
      })
      .parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "mail.preview:" + id,
      { ...input, version },
      async (ctx) => {
        const { history, ...review } = await audience(
          ctx,
          await locked(ctx, id, version),
          input.body,
          input.cc,
          undefined,
          input.quote,
          input.documents,
          store,
        );
        return {
          ...review,
          ...(history
            ? {
                quotation: {
                  body: history.body,
                  recipients: history.recipients,
                },
              }
            : {}),
        };
      },
    );
  });
  for (const path of [
    "me/tickets/:id/replies",
    "agent/tickets/:id/replies",
    "agent/tickets/:id/notes",
  ]) {
    app.post("/v1/" + path, { bodyLimit: 1600000 }, async (req, res) => {
      const id = ticketId(req.params);
      const input = z
        .object({
          body,
          attachment: upload.optional(),
          documents: documentIds.optional(),
          approval:
            path === "agent/tickets/:id/replies"
              ? approval.optional()
              : z.never().optional(),
          suggestion:
            path === "agent/tickets/:id/replies"
              ? z.uuid().optional()
              : z.never().optional(),
        })
        .strict()
        .parse(req.body);
      const customer = path.startsWith("me/");
      const version = customer
        ? undefined
        : matchVersion(req.headers["if-match"]);
      const result = await command(
        db,
        req,
        customer ? ["requester"] : ["admin", "agent"],
        path + ":" + id,
        { ...input, version },
        async (ctx) => {
          if (input.suggestion) await review(ctx, id, input.suggestion, "sent");
          const posted = await postMessage(
            ctx,
            id,
            input.body,
            path.endsWith("notes"),
            version,
            input.attachment,
            input.approval,
            store,
          );
          if (input.documents)
            await linkDocuments(
              ctx,
              input.documents,
              posted.id,
              "message_id" in posted ? posted.message_id : undefined,
              store,
            );
          return posted;
        },
      );
      return res.code(201).send(result);
    });
  }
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
      async (ctx) => {
        if (patch.group_id !== undefined || patch.assignee_id !== undefined)
          await rosterLock(ctx.c, ctx.user.workspace_id, false);
        return setProperties(ctx, await locked(ctx, id, version), patch);
      },
    );
  });
  app.post("/v1/me/tickets", { bodyLimit: 1600000 }, async (req, res) => {
    const input = creation
      .extend({ documents: documentIds.optional() })
      .parse(req.body);
    const result = await command(
      db,
      req,
      ["requester"],
      "ticket.create",
      input,
      async (ctx) => {
        const ticket = await createTicket(ctx, input);
        if (input.documents)
          await linkDocuments(
            ctx,
            input.documents,
            ticket.id,
            undefined,
            store,
          );
        return ticket;
      },
    );
    const { id, number, status } = result;
    return res.code(201).send({ id, number, status });
  });
}
