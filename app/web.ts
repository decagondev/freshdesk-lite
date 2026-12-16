import { readFileSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { actor, type Actor } from "./identity.ts";
import { publicForm } from "./public-form.ts";
import { Problem } from "./http.ts";

export function html(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
const signIn = `<section class="login panel">
 <span class="eyebrow">Support desk</span><h1>Welcome back</h1>
 <p>Use a one-time code to open your workspace.</p>
 <form id="login">
 <label>Workspace<input name="workspace" required maxlength="64" autocomplete="organization" placeholder="north"></label>
 <label>Email address<input type="email" name="email" required autocomplete="email" placeholder="requester@north.example"></label>
 <div hidden id="verify"><label>Verification code<input name="code" autocomplete="one-time-code" maxlength="32"></label>
 <p class="hint">Use the latest code from your local test mailbox. It expires after ten minutes.</p></div>
 <button id="continue">Request code →</button><button type="button" class="secondary" id="reset" hidden>Start again</button>
 </form></section>`;
async function intake(pool: Pool, w: string) {
  const config = await publicForm(pool, w);
  const type = config.types.find((t) => t.id === config.default_type_id);

  const subject = `<label>Subject<input name="subject" maxlength="160" required placeholder="What do you need help with?"></label>`;
  const message = `<label>Message<textarea name="body" maxlength="10000" required rows="7" placeholder="Describe the issue and what you’ve tried so far."></textarea></label>`;
  return `<section class="intake">
 <div><span class="eyebrow">New request</span><h1>${html(type?.name ?? "How can we help?")}</h1>
 <p>${html(type?.instructions || "Tell the support team what happened and what you were trying to do.")}</p></div>
 <details id="guides" class="panel spaced"><summary>Search the help centre</summary><div id="guidance"></div></details>
 <div id="request-type"></div>
 <form id="intake" data-config="${html(JSON.stringify(config))}" class="panel">
 ${type?.layout === "message-first" ? message + subject : subject + message}
 <div id="public-fields"></div>
 <p class="hint">Please leave out passwords, payment details and private account information.</p>
 <div><button>Submit request →</button></div>
 </form></section>`;
}
function layout(
  user: Actor | undefined,
  content: string,
  settings?: {
    screenshot_mode: string;
    document_mode: string;
    document_types: string[];
    document_limit: number;
  },
) {
  const wide = user?.staff_scope === "workspace";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Freshdesk Lite · Support</title><link rel="stylesheet" href="/assets/desk.css"><link rel="icon" href="/assets/mark.svg">
 <script type="module" src="/assets/desk.js"></script></head>
 <body data-workspace="${html(user?.workspace ?? "")}" data-screenshots="${Boolean(settings && settings.screenshot_mode !== "off")}" data-documents="${settings && settings.document_mode !== "off" ? html(settings.document_types.join(",")) : ""}" data-document-limit="${settings?.document_limit ?? 0}" data-actor="${user?.id ?? ""}" data-role="${user?.role ?? ""}" data-scope="${user?.staff_scope ?? ""}">
 <a class="skip" href="#main">Skip to content</a>
 <header><a class="brand" href="/"><img alt="" width="38" height="38" src="/assets/mark.svg"> Freshdesk Lite</a>
 ${
   user
     ? `<span class="team">${html(user.workspace)}</span>
 <span class="user">${html(user.name)}</span><button id="logout" class="secondary">Sign out</button>`
     : '<span class="team">Local staging</span>'
 }</header>
 ${user?.role === "requester" ? '<nav aria-label="Requests"><a href="/">New request</a><a href="/?requests">My requests</a></nav>' : ""}
 ${user && user.role !== "requester" ? `<nav aria-label="Team"><a href="/">Inbox</a>${wide ? '<a href="/?contacts">Contacts</a>' : ""}${wide || user.staff_scope === "lead" ? '<a href="/?groups">Groups</a>' : ""}<a href="/?alerts">My alerts</a>${user.role === "admin" || user.staff_scope === "lead" ? '<a href="/?feedback">Feedback</a><a href="/?reports">Reports</a>' : ""}<a href="/?calls">Calls</a>${wide ? '<a href="/?editor">Articles</a>' : ""}<a href="/?internal">Staff guides</a><a href="/?library">Saved replies</a>${user.role === "admin" ? '<a href="/?mail">Mail operations</a><a href="/?documents">Documents</a><a href="/?workflow">Workflows</a><a href="/?access">Staff access</a><a href="/?rules">Routing rules</a><a href="/?connectors">Connectors</a>' : ""}</nav>` : ""}
 <main id="main"><p role="alert" id="warning" tabindex="-1"></p>
 <div id="screen">${content}</div></main></body></html>`;
}

export function web(app: FastifyInstance, pool: Pool) {
  for (const file of [
    "desk.css",
    "desk.js",
    "documents.js",
    "calls.js",
    "contacts.js",
    "companies.js",
    "groups.js",
    "staff-access.js",
    "alerts.js",
    "feedback.js",
    "reports.js",
    "workflow.js",
    "calendar.js",
    "targets.js",
    "clocks.js",
    "schedule.js",
    "forms.js",
    "fields.js",
    "answers.js",
    "intake.js",
    "case-history.js",
    "case-links.js",
    "merge.js",
    "contact-links.js",
    "widget.js",
    "chat.js",
    "embed.js",
    "embed.css",
    "common.js",
    "portal.js",
    "guidance.js",
    "inbox.js",
    "batch.js",
    "views.js",
    "editor.js",
    "internal.js",
    "library.js",
    "insert.js",
    "references.js",
    "suggestions.js",
    "ratings.js",
    "presets.js",
    "presence.js",
    "classify.js",
    "routing.js",
    "capabilities.js",
    "connectors.js",
    "clients.js",
    "subscriptions.js",
    "escalation.js",
    "tracker.js",
    "tracker-sync.js",
    "mail.js",
    "mailboxes.js",
    "conversation.js",
    "proposals.js",
    "mark.svg",
  ]) {
    const data = readFileSync(new URL("../web/" + file, import.meta.url));
    const type = file.endsWith(".css")
      ? "text/css"
      : file.endsWith(".svg")
        ? "image/svg+xml"
        : "text/javascript";
    app.get("/assets/" + file, async (_req, res) => res.type(type).send(data));
  }
  app.get("/", async (req, res) => {
    const user = await actor(pool, req).catch((e) => {
      if (e instanceof Problem && e.statusCode === 401) return undefined;
      throw e;
    });
    const screen = Object.hasOwn(req.query as object, "help")
      ? '<section class="intake" id="guidance"></section>'
      : !user
        ? signIn
        : user.role === "requester"
          ? Object.hasOwn(req.query as object, "requests")
            ? '<section class="intake" id="history" aria-live="polite">Loading requests…</section>'
            : await intake(pool, user.workspace_id)
          : '<div id="inbox">Loading inbox…</div>';
    return res
      .type("text/html")
      .send(
        layout(
          user,
          screen,
          user
            ? (
                await pool.query(
                  "SELECT screenshot_mode,document_mode,document_types,document_limit FROM workspaces WHERE id=$1",
                  [user.workspace_id],
                )
              ).rows[0]
            : undefined,
        ),
      );
  });
}
