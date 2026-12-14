import type { PoolClient } from "pg";
import type { Ticket } from "../lifecycle.ts";
import { Problem } from "../http.ts";

// Header participants do not establish prior access. Quote one original body, never a rendered chain.
export async function quotation(
  c: PoolClient,
  ticket: Ticket,
  quote: string | undefined,
  to: string,
  cc: string[],
) {
  if (!quote) return;
  const {
    rows: [original],
  } = await c.query(
    `SELECT m.body,m.author_id=$4 AS requester,ARRAY(
   SELECT o.payload->>'to' FROM mail_outbox o WHERE (o.workspace_id,o.ticket_id,o.message_id)=(m.workspace_id,m.ticket_id,m.id)
   AND o.state='delivered' AND o.provider_id IS NOT NULL
   ) AS delivered FROM messages m WHERE m.workspace_id=$1 AND m.ticket_id=$2 AND m.id=$3 AND m.visibility='public'`,
    [ticket.workspace_id, ticket.id, quote, ticket.requester_id],
  );
  if (!original)
    throw new Problem(409, "Choose a public message in this conversation.");
  const recipients = [to, ...cc].filter((address) =>
    original.requester ? address === to : original.delivered.includes(address),
  );
  if (!recipients.length)
    throw new Problem(409, "No reviewed recipient has access to this message.");
  return { id: quote, body: original.body as string, recipients };
}

function paragraphs(value: string, bold = false) {
  return value
    .split(/\n{2,}/)
    .map((p) => {
      let escaped = p
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
      if (bold)
        escaped = escaped.replace(
          /\*\*([^*\n]{1,160})\*\*/g,
          "<strong>$1</strong>",
        );
      return "<p>" + escaped.replaceAll("\n", "<br>") + "</p>";
    })
    .join("");
}
export function formatReply(body: string, quote?: string) {
  const reply = body.replace(/\r\n?/g, "\n");
  const history = quote?.replace(/\r\n?/g, "\n");
  return {
    text:
      reply +
      (history
        ? "\n\n" +
          history
            .split("\n")
            .map((line) => "> " + line)
            .join("\n")
        : ""),
    html:
      paragraphs(reply, true) +
      (history ? "<blockquote>" + paragraphs(history) + "</blockquote>" : ""),
  };
}

export function alternatives(ref: string, text: string, html: string) {
  const boundary = "desk-" + ref;
  const part = (type: string, value: string) => [
    "--" + boundary,
    "Content-Type: text/" + type + "; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    ...(Buffer.from(value.replace(/\r?\n/g, "\r\n"))
      .toString("base64")
      .match(/.{1,76}/g) ?? []),
  ];
  return [
    "MIME-Version: 1.0",
    'Content-Type: multipart/alternative; boundary="' + boundary + '"',
    "",
    ...part("plain", text),
    ...part("html", html),
    "--" + boundary + "--",
    "",
  ];
}
export function mixed(
  ref: string,
  body: string[],
  attachments: { mime: string; name: string; base64: string }[],
) {
  const boundary = "files-" + ref;
  return [
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="' + boundary + '"',
    "",
    "--" + boundary,
    ...body.slice(1),
    ...attachments.flatMap((file) => [
      "--" + boundary,
      "Content-Type: " + file.mime,
      "Content-Disposition: attachment; filename*=UTF-8''" +
        encodeURIComponent(file.name)
          .replaceAll("(", "%28")
          .replaceAll(")", "%29"),
      "Content-Transfer-Encoding: base64",
      "",
      ...(file.base64.match(/.{1,76}/g) ?? []),
    ]),
    "--" + boundary + "--",
    "",
  ];
}
