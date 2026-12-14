import { createHash } from "node:crypto";
import { alternatives } from "./format.ts";
import { z } from "zod";
import {
  domain,
  mailbox,
  type Accepted,
  type MailProvider,
  type Outgoing,
  type Receipt,
} from "./provider.ts";

// No DNS, network or credential configuration. All state belongs to a single local exercise.
export class SimulatedMail implements MailProvider {
  readonly messages = new Map<string, Receipt>();
  readonly accepted = new Map<string, Accepted>();
  async fetch(id: string) {
    const mail = this.messages.get(id);
    if (!mail) throw Error("Unknown provider record");
    return structuredClone(mail);
  }
  async send(key: string, mail: Outgoing) {
    const previous = this.accepted.get(key);
    if (previous) return previous;
    const sender = mail.from ?? mailbox;
    if (
      !z.email().endsWith(".example").safeParse(sender).success ||
      !z.email().safeParse(mail.to).success ||
      !z.email().safeParse(mail.visibleTo ?? mail.to).success ||
      mail.cc?.some((r) => !z.email().safeParse(r).success) ||
      /[\r\n\0]/.test(mail.subject) ||
      mail.parents.some((p) => !/^<[^<>\s]+@[^<>\s]+>$/.test(p))
    )
      throw Error("Invalid envelope");
    const ref = createHash("sha256").update(key).digest("hex").slice(0, 24);
    const result = {
      providerId: "sim-" + ref,
      messageId: "<sent-" + ref + "@" + domain + ">",
    };
    const headers = [
      "From: " + sender,
      "To: " + (mail.visibleTo ?? mail.to),
      ...(mail.cc?.length ? ["Cc: " + mail.cc.join(", ")] : []),
      ...(mail.automatic
        ? ["Auto-Submitted: auto-generated", "X-Auto-Response-Suppress: All"]
        : []),
      "Reply-To: " + sender,
      "Message-ID: " + result.messageId,
      "Subject: " + mail.subject,
    ];
    if (mail.parents.length)
      headers.push(
        "In-Reply-To: " + mail.parents.at(-1),
        "References: " + mail.parents.join(" "),
      );
    const raw = [
      ...headers,
      ...(mail.html
        ? alternatives(ref, mail.text, mail.html)
        : ["Content-Type: text/plain; charset=utf-8", "", mail.text]),
    ].join("\r\n");
    this.messages.set(result.providerId, {
      providerId: result.providerId,
      recipient: mail.to,
      raw,
    });
    this.accepted.set(key, result);
    return result;
  }
}
// A durable local receiver used across worker restarts.
export function localSender(db: import("pg").Pool | import("pg").PoolClient) {
  return {
    async send(key: string, mail: Outgoing): Promise<Accepted> {
      const transport = new SimulatedMail();
      const receipt = await transport.send(key, mail);
      const { raw } = await transport.fetch(receipt.providerId);
      const {
        rows: [saved],
      } = await db.query(
        `INSERT INTO simulated_deliveries(send_key,payload,receipt,raw)
 VALUES($1,$2,$3,$4) ON CONFLICT(send_key) DO UPDATE SET send_key=excluded.send_key
 WHERE simulated_deliveries.payload=excluded.payload RETURNING receipt`,
        [key, mail, receipt, raw],
      );
      if (!saved) throw Error("Send key payload changed");
      return saved.receipt;
    },
  };
}
