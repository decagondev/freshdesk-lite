import type { Pool } from "pg";
import { threadNext } from "../../app/mail/threading.ts";
import { mailbox } from "../../app/mail/provider.ts";
import { randomUUID } from "node:crypto";
export async function emailTicket(
  db: Pool,
  address = "maya@north.example",
  subject = "Invoice",
  internetId = "<one@north.example>",
) {
  const content = {
    address,
    subject,
    text: "Please send a statement",
    headers: [{ name: "message-id", value: internetId }],
  };
  await db.query(
    `INSERT INTO inbound_mail(workspace_id,account,provider_id,mailbox,state,content)
    SELECT id,'local',$1,$2,'ready',$3 FROM workspaces WHERE slug='north'`,
    [randomUUID(), mailbox, content],
  );
  const result = await threadNext(db);
  if (!result?.ticketId) throw Error("No ticket");
  return result.ticketId;
}
export async function due(db: Pool) {
  await db.query(
    "UPDATE mail_outbox SET next_attempt=now() WHERE state='uncertain'",
  );
}
export async function held(
  db: Pool,
  address: string | null = "maya@north.example",
) {
  const id = randomUUID();
  const content = {
    address,
    subject: "Re: Unknown reference",
    text: "A follow-up",
    headers: [
      { name: "message-id", value: "<" + id + "@north.example>" },
      { name: "references", value: "<unknown@north.example>" },
    ],
  };
  const {
    rows: [mail],
  } = await db.query(
    `INSERT INTO inbound_mail(workspace_id,account,provider_id,mailbox,state,content,reason)
    SELECT id,'local',$1,$2,'held',$3,$4 FROM workspaces WHERE slug='north' RETURNING id`,
    [id, mailbox, content, address ? "uncertain_thread" : "sender_review"],
  );
  return mail.id;
}
