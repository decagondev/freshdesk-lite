import { deliveryReport } from "./intake.ts";
import { participants, externalParticipants } from "./participants.ts";
import { scan, type Scanned } from "../attachments.ts";
import { convert } from "html-to-text";
import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { tx } from "../database.ts";
import { audit } from "../audit.ts";
import {
  parseMail,
  sender,
  type MailProvider,
  type Receipt,
} from "./provider.ts";

export function localReader(db: Pool) {
  return {
    async fetch(id: string): Promise<Receipt> {
      const {
        rows: [row],
      } = await db.query(
        "SELECT payload FROM simulated_provider_mail WHERE provider_id=$1",
        [id],
      );
      if (!row) throw Error("Mail unavailable");
      return row.payload;
    },
  };
}
export async function extract(receipt: Receipt, mode = "off") {
  const email = await parseMail(receipt.raw);
  // A delivery report is never proof of a bounce. Only reconciled provider feedback changes suppression.
  if (email.headers.some((h) => deliveryReport(h.key, h.value)))
    return { reason: "delivery_report", content: null };
  const address = sender(email, receipt.evidence);
  const people = participants(email, address, receipt.recipient);
  if (!people) return { reason: "participant_limit", content: null };
  const fields = [
    "message-id",
    "in-reply-to",
    "references",
    "auto-submitted",
    "x-autoreply",
    "x-autorespond",
    "precedence",
    "return-path",
    "x-auto-response-suppress",
    "content-type",
  ];
  const headers = email.headers
    .filter((h) => fields.includes(h.key))
    .map((h) => ({ name: h.key, value: h.value }));
  const subject = email.subject?.trim() || "(No subject)";
  const html = email.html ?? "";
  const text =
    email.text?.trim() ||
    (html.length && html.length <= 200_000
      ? convert(html, {
          wordwrap: false,
          selectors: [
            { selector: "a", options: { ignoreHref: true } },
            { selector: "img", format: "skip" },
            { selector: "style", format: "skip" },
            { selector: "script", format: "skip" },
          ],
        }).trim()
      : "");
  const unsupported =
    (email.attachments.length > 0 && mode === "off") ||
    !text ||
    text.length > 10000 ||
    subject.length > 160 ||
    JSON.stringify([text, subject, headers]).includes("\\u0000");
  if (unsupported) return { reason: "unsupported_content", content: null };
  let attachment: Scanned | undefined;
  if (email.attachments.length) {
    const part = email.attachments[0];
    attachment =
      email.attachments.length !== 1 || typeof part.content === "string"
        ? { status: "unsupported" }
        : await scan(
            {
              mime: part.mimeType,
              base64: Buffer.from(new Uint8Array(part.content)).toString(
                "base64",
              ),
            },
            mode,
          );
  }
  return {
    reason: address ? null : "sender_review",
    content: {
      address,
      subject,
      text,
      headers,
      attachment,
      participants: people,
    },
  };
}
async function bounded<T>(promise: Promise<T>, ms: number) {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("Timed out")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
export async function fetchNext(
  db: Pool,
  provider: Pick<MailProvider, "fetch">,
  timeout = 3000,
) {
  return tx(db, async (c) => {
    const {
      rows: [row],
    } =
      await c.query(`SELECT * FROM inbound_mail WHERE state='queued' AND next_attempt<=now()
    ORDER BY next_attempt,id LIMIT 1 FOR UPDATE SKIP LOCKED`);
    if (!row) return null;
    // Bounded, read-only provider call. An interrupted transaction leaves the job available.
    let reason: string | null = null;
    let content = null;
    let state = "ready";
    const receipt = await bounded(
      provider.fetch(row.provider_id),
      timeout,
    ).catch(() => null);
    if (!receipt) {
      reason = "fetch_failed";
      state = row.attempts >= 2 ? "held" : "queued";
    } else if (
      receipt.providerId !== row.provider_id ||
      receipt.recipient.toLowerCase() !==
        (row.envelope_recipient ?? row.mailbox)
    ) {
      state = "held";
      reason = "route_mismatch";
    } else {
      const {
        rows: [workspace],
      } = await c.query("SELECT screenshot_mode FROM workspaces WHERE id=$1", [
        row.workspace_id,
      ]);
      const parsed = await extract(receipt, workspace.screenshot_mode).catch(
        () => ({
          reason: "invalid_message",
          content: null,
        }),
      );
      reason = parsed.reason;
      content = parsed.content;
      if (content)
        content.participants = await externalParticipants(
          c,
          row.workspace_id,
          content.participants,
        );
      if (reason) state = "held";
    }
    await c.query(
      `UPDATE inbound_mail SET attempts=attempts+1,state=$2,reason=$3,content=$4,
   next_attempt=now()+(attempts+1)*interval '15 seconds' WHERE id=$1`,
      [row.id, state, reason, content],
    );
    await audit(
      c,
      randomUUID(),
      row.workspace_id,
      null,
      "mail." + state,
      row.id,
    );
    return { id: row.id, state, reason };
  });
}
