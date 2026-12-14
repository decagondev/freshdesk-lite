import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Command } from "../commands.ts";
import type { Ticket } from "../lifecycle.ts";
import { Problem } from "../http.ts";
import { available, documentIds } from "../files/access.ts";
import { snapshot, checkSize } from "../files/mail.ts";
import type { ObjectStore } from "../files/storage.ts";
import { quotation } from "./format.ts";
import { advice } from "./feedback.ts";

export const copies = z
  .array(
    z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email().max(254).endsWith(".example")),
  )
  .max(10);
export const approval = z.strictObject({
  cc: copies,
  documents: documentIds.optional(),
  quote: z.uuid().optional(),
  expires: z.number().int().positive(),
  confirm: z.string().regex(/^[a-f0-9]{64}$/),
});
export type Approval = z.infer<typeof approval>;
const key = randomBytes(32);

// Local previews are short lived. A service restart requires another review but cannot invalidate an accepted receipt.
export async function audience(
  ctx: Command,
  ticket: Ticket,
  text: string,
  requested: string[],
  approved?: Approval,
  quote = approved?.quote,
  documents = approved?.documents,
  store?: ObjectStore,
) {
  const { c, user } = ctx;
  if (ticket.source !== "email" || ticket.status === "closed")
    throw new Problem(409, "Review an open email conversation.");
  const w = user.workspace_id;
  const {
    rows: [box],
  } = await c.query(
    "SELECT sender FROM mailboxes WHERE workspace_id=$1 AND address=$2 AND active FOR SHARE",
    [w, ticket.mailbox],
  );
  if (!box)
    throw new Problem(
      409,
      "Receiving mailbox unavailable. Ask an administrator to resume it.",
    );
  const {
    rows: [contact],
  } = await c.query(
    "SELECT channel_address AS recipient FROM members WHERE workspace_id=$1 AND id=$2 AND channel=$3 FOR SHARE",
    [w, ticket.requester_id, "email:" + ticket.mailbox],
  );
  if (!contact) throw new Problem(409, "Mail destination needs review");
  const to: string = contact.recipient;
  const addresses = [...new Set([to, ...requested])].sort();
  // Acquire in a consistent order, sharing the feedback recorder's per-address lock.
  for (const address of addresses)
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,1))", [
      w + address,
    ]);
  const { rows } = await c.query(
    `SELECT recipient FROM mail_suppression WHERE workspace_id=$1 AND recipient=ANY($2::text[])
 UNION SELECT recipient FROM mailbox_routes WHERE workspace_id=$1 AND recipient=ANY($2::text[])`,
    [w, addresses],
  );
  const blocked = new Set(rows.map((r) => r.recipient));
  if (blocked.has(to)) throw new Problem(409, advice);
  blocked.add(to);
  const unique = [...new Set(requested)];
  const cc = unique.filter((r) => !blocked.has(r));
  const excluded = unique.filter((r) => blocked.has(r));
  const expires = approved?.expires ?? Date.now() + 600000;
  const from: string = box.sender;
  const history = await quotation(c, ticket, quote, to, cc);
  const files = documents
    ? (await available(ctx, documents, store)).map(snapshot)
    : undefined;
  if (files) checkSize(files, text, history?.body);
  const digest = createHmac("sha256", key)
    .update(
      JSON.stringify([
        w,
        user.id,
        ticket.id,
        ticket.version,
        ticket.mailbox,
        from,
        to,
        cc,
        text,
        history,
        files,
        expires,
      ]),
    )
    .digest();
  if (
    approved &&
    (Date.now() >= expires ||
      excluded.length ||
      !timingSafeEqual(digest, Buffer.from(approved.confirm, "hex")))
  )
    throw new Problem(409, "Review the recipients and reply again.");
  return {
    from,
    to,
    excluded,
    history,
    files,
    approval: {
      cc,
      quote,
      documents,
      expires,
      confirm: digest.toString("hex"),
    },
  };
}
