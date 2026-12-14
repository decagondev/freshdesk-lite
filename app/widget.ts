import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { tx } from "./database.ts";
import { Problem } from "./http.ts";
import type { Actor, DeliverLogin } from "./identity.ts";
import { createTicket, creation } from "./tickets.ts";
import { chatDigest, staffed } from "./chat.ts";
import { verifiedRequester } from "./contacts.ts";
import { audit } from "./audit.ts";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const workspace = z.string().trim().min(1).max(64);
const contact = z
  .object({ workspace, email: z.email().max(254).toLowerCase() })
  .strict();
const proof = contact.extend({ code: z.string().trim().length(32) });
const limited = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };
export async function verifyVisitor(
  c: PoolClient,
  input: z.infer<typeof proof>,
) {
  const digest = hash(input.code);
  const {
    rows: [member],
  } = await c.query<
    Actor & { fingerprint: string | null; ticket_id: string | null }
  >(
    `SELECT m.id,m.workspace_id,m.name,m.role,w.slug AS workspace,k.fingerprint,k.ticket_id
 FROM widget_codes k JOIN members m ON (m.workspace_id,m.id)=(k.workspace_id,k.requester_id)
 JOIN workspaces w ON w.id=k.workspace_id WHERE w.slug=$1 AND m.email=$2 AND m.active AND m.role='requester'
 AND k.digest=$3 AND k.expires_at>now() FOR UPDATE OF k`,
    [input.workspace, input.email, digest],
  );
  if (!member) throw new Problem(401, "Invalid or expired verification code.");
  return { member, digest };
}
export function widget(app: FastifyInstance, db: Pool, deliver: DeliverLogin) {
  app.get("/support/demo", async (_req, res) =>
    res.type("text/html")
      .send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Support widget demo</title><link rel="stylesheet" href="/assets/desk.css"></head><body><main class="intake"><h1>Support widget</h1><p>Search published help or leave the team a message.</p>
 <a href="/" target="_blank" rel="noopener">Open support portal</a>
 <script src="/assets/embed.js" data-workspace="north"></script></main></body></html>`),
  );
  app.get("/support/widget", async (req, res) => {
    const data = z
      .object({ parent: z.string(), workspace })
      .strict()
      .parse(req.query);
    const self = "http://" + req.host;
    if (data.parent !== self && data.parent !== "http://127.0.0.1:4193")
      throw new Problem(403, "Use the support portal.");
    return res
      .header(
        "content-security-policy",
        `default-src 'self'; base-uri 'none'; frame-ancestors ${data.parent}; form-action 'self'`,
      )
      .type("text/html")
      .send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Contact support</title>
 <link rel="stylesheet" href="/assets/desk.css"><script type="module" src="/assets/widget.js"></script></head>
 <body><main id="widget"><h1>How can we help?</h1><p role="alert" id="warning"></p>
 <form id="lookup"><label>Search articles<input name="q" type="search" maxlength="160"></label><button>Search</button></form>
 <div id="hits" aria-live="polite"></div>
 <section id="offline" class="spaced"><h2>Leave a message</h2><p>Agents can follow up in the portal. Verify your email to send a request.</p>
 <form id="code"><label>Email address<input name="email" type="email" required maxlength="254"></label><button>Send verification code</button></form>
 <form id="message" hidden><label>Verification code<input name="code" required maxlength="32" autocomplete="one-time-code"></label>
 <label>Subject<input name="subject" required maxlength="160"></label>
 <label>Message<textarea name="body" required rows="4" maxlength="10000"></textarea></label>
 <label class="row"><input type="checkbox" name="chat">Chat now if an agent is available</label>
 <button>Submit request</button><button type="button" id="reset" class="secondary">Use another email</button></form></section>
 <p class="spaced"><a href="/" target="_blank" rel="noopener">Open support portal</a></p></main></body></html>`);
  });
  app.post("/v1/widget/code", limited, async (req, res) => {
    const target = contact.parse(req.body);
    const code = randomBytes(24).toString("base64url");
    const { rowCount } = await db.query(
      `INSERT INTO widget_codes(workspace_id,requester_id,digest)
 SELECT w.id,m.id,$3 FROM members m JOIN workspaces w ON m.workspace_id=w.id
 WHERE w.slug=$1 AND m.email=$2 AND m.active AND m.role='requester' AND m.channel IS NULL`,
      [target.workspace, target.email, hash(code)],
    );
    if (rowCount) await deliver({ ...target, code });
    return res.code(202).send({ requested: true });
  });
  app.post("/v1/widget/request", limited, async (req) => {
    const input = proof
      .extend({
        request: creation.omit({
          attachment: true,
          form_version: true,
          type_id: true,
          answers: true,
        }),
        chat: z.uuid().optional(),
      })
      .parse(req.body);
    return tx(db, async (c) => {
      const { member, digest } = await verifyVisitor(c, input);
      await verifiedRequester(c, member.workspace_id, member.id, "widget");
      const fingerprint = hash(JSON.stringify([input.request, input.chat]));
      if (member.ticket_id) {
        if (member.fingerprint !== fingerprint)
          throw new Problem(409, "Request already sent. Get a fresh code.");
        const {
          rows: [ticket],
        } = await c.query(
          "SELECT number FROM tickets WHERE workspace_id=$1 AND id=$2",
          [member.workspace_id, member.ticket_id],
        );
        if (input.chat) {
          const found = await c.query(
            "SELECT 1 FROM chat_sessions WHERE workspace_id=$1 AND ticket_id=$2 AND digest=$3",
            [member.workspace_id, member.ticket_id, chatDigest(input.chat)],
          );
          return { ...ticket, chat: !!found.rowCount };
        }
        return ticket;
      }
      const live = input.chat && (await staffed(c, member.workspace_id));
      const ticket = await createTicket(
        { c, user: member, trace: req.id },
        input.request,
        null,
        live ? "chat" : "widget",
      );
      if (live && input.chat)
        await c.query(
          "INSERT INTO chat_sessions(workspace_id,ticket_id,digest) VALUES($1,$2,$3)",
          [member.workspace_id, ticket.id, chatDigest(input.chat)],
        );
      await c.query(
        "UPDATE widget_codes SET fingerprint=$2,ticket_id=$3 WHERE digest=$1",
        [digest, fingerprint, ticket.id],
      );
      await audit(
        c,
        req.id,
        member.workspace_id,
        member.id,
        "widget.verified",
        ticket.id,
      );
      return { number: ticket.number, ...(input.chat ? { chat: !!live } : {}) };
    });
  });
}
