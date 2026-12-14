import type { FileRef } from "../files/mail.ts";
import PostalMime, { addressParser, type Email } from "postal-mime";
import { z } from "zod";

export type Evidence = {
  verifiedAddress: string;
  aligned: boolean;
  forwarded: boolean;
};
export type Receipt = {
  providerId: string;
  recipient: string;
  raw: string;
  evidence?: Evidence;
};
export type Outgoing = {
  from?: string;
  // A send key always authorises one envelope recipient. Visible headers are display only.
  to: string;
  visibleTo?: string;
  cc?: string[];
  subject: string;
  text: string;
  html?: string;
  files?: FileRef[];
  attachments?: (FileRef & { base64: string })[];
  automatic?: boolean;
  parents: string[];
};
export type Accepted = { providerId: string; messageId: string };
export interface MailProvider {
  fetch(id: string): Promise<Receipt>;
  send(key: string, mail: Outgoing): Promise<Accepted>;
}
export const domain = "pilot.north.example";
export const mailbox = "help@" + domain;
export async function parseMail(raw: string) {
  if (Buffer.byteLength(raw) > 2 * 1024 * 1024)
    throw Error("Message too large");
  return PostalMime.parse(raw, {
    maxHeadersSize: 65536,
    maxPartCount: 60,
    maxNestingDepth: 10,
  });
}
// Only provider metadata is trusted for sender evidence. Message headers are untrusted input.
export function sender(message: Email, evidence?: Evidence) {
  const from = message.headers.filter((h) => h.key === "from");
  if (from.length !== 1 || !evidence?.aligned || evidence.forwarded !== false)
    return null;
  const addresses = addressParser(from[0].value);
  if (addresses.length !== 1) return null;
  const address = addresses[0].address?.trim().toLowerCase();
  if (
    !address ||
    !z.email().safeParse(address).success ||
    address !== evidence.verifiedAddress.toLowerCase()
  )
    return null;
  if (
    message.replyTo &&
    (message.replyTo.length !== 1 ||
      message.replyTo[0].address?.toLowerCase() !== address)
  )
    return null;
  return address;
}
export function checkRoute(input: {
  mx: string;
  returnPath: string;
  spf: string;
  dkim: string;
  dmarc: string;
  tls: boolean;
}) {
  return {
    route: input.mx === "inbound.simulator.example",
    returnPath: input.returnPath === "bounce@" + domain,
    spf: input.spf === domain,
    dkim: input.dkim === domain,
    dmarc: input.dmarc === "pass",
    tls: input.tls === true,
  };
}
