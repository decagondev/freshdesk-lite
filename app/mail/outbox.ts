import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { tx } from "../database.ts";
import { audit } from "../audit.ts";
import type { Command } from "../commands.ts";
import type { Ticket } from "../lifecycle.ts";
import { formatReply } from "./format.ts";
import { attach } from "../files/access.ts";
import { deliveryFiles } from "../files/mail.ts";
import type { ObjectStore } from "../files/storage.ts";
import { audience, type Approval } from "./audience.ts";
import { reconcile, advice } from "./feedback.ts";
import { Problem } from "../http.ts";
import {
  mailbox as pilot,
  type MailProvider,
  type Outgoing,
  type Accepted,
} from "./provider.ts";

export async function enqueue(
  { c, trace, user }: Command,
  ticket: Ticket,
  msg: string,
  text: string,
  approved?: Approval,
  store?: ObjectStore,
) {
  const w = user.workspace_id;
  const mailbox = ticket.mailbox;
  const {
    from,
    to,
    history,
    files,
    approval: { cc },
  } = await audience(
    { c, trace, user },
    ticket,
    text,
    approved?.cc ?? [],
    approved,
    undefined,
    undefined,
    store,
  );
  if (files) await attach({ c, user, trace }, files, msg);
  const { rows } = await c.query(
    `SELECT l.internet_id FROM mail_links l
 WHERE l.workspace_id=$1 AND l.mailbox=$2 AND l.ticket_id=$3
 AND NOT EXISTS (SELECT 1 FROM mail_outbox o WHERE (o.workspace_id,o.message_id,o.internet_id)=(l.workspace_id,l.message_id,l.internet_id) AND o.copy_index>0) ORDER BY linked_at DESC,internet_id LIMIT 20`,
    [w, mailbox, ticket.id],
  );
  if (!rows.length) throw new Problem(409, "Mail history needs review");
  let primary: string | undefined;
  for (const [index, recipient] of [to, ...cc].entries()) {
    const payload: Outgoing = {
      from,
      to: recipient,
      ...(cc.length ? { visibleTo: to, cc } : {}),
      ...(files ? { files } : {}),
      subject: "Re: " + ticket.subject,
      ...formatReply(
        text,
        history?.recipients.includes(recipient) ? history.body : undefined,
      ),
      parents: index ? [] : rows.reverse().map((r) => r.internet_id),
    };
    const {
      rows: [job],
    } = await c.query(
      `INSERT INTO mail_outbox(workspace_id,ticket_id,message_id,mailbox,payload,copy_index)
 VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
      [w, ticket.id, msg, mailbox, payload, index],
    );
    primary ??= job.id;
    await audit(c, trace, w, user.id, "mail.enqueued", job.id);
  }
  return primary;
}
type Job = {
  id: string;
  workspace_id: string;
  ticket_id: string;
  message_id: string;
  mailbox: string;
  payload: Outgoing;
  attempts: number;
};
// Commit an uncertain lease before contacting the provider. A lost worker never leaves an apparently unsent item.
async function claim(db: Pool) {
  return tx(db, async (c) => {
    const {
      rows: [job],
    } = await c.query<Job>(
      `WITH candidate AS (
    SELECT o.id FROM mail_outbox o
     JOIN mailboxes b ON (b.workspace_id,b.address)=(o.workspace_id,o.mailbox)
     JOIN tickets t ON (t.workspace_id,t.id,t.mailbox)=(o.workspace_id,o.ticket_id,o.mailbox)
     WHERE o.state IN ('queued','uncertain') AND o.next_attempt<=now()
     AND (o.first_attempt IS NULL OR o.first_attempt>now()-interval '20 hours')
     AND o.attempts<5 AND b.active AND b.sender=coalesce(o.payload->>'from',$1)
     AND EXISTS(SELECT 1 FROM workspaces w WHERE w.id=o.workspace_id AND NOT w.mail_paused)
     AND NOT EXISTS(SELECT 1 FROM mail_outbox p WHERE p.workspace_id=o.workspace_id AND p.ticket_id=o.ticket_id AND p.message_id<>o.message_id
       AND p.state IN ('queued','uncertain') AND (p.created_at,p.id)<(o.created_at,o.id))
     ORDER BY o.next_attempt,o.created_at,o.copy_index,o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED FOR SHARE OF b SKIP LOCKED)
    UPDATE mail_outbox m SET attempts=attempts+1,first_attempt=coalesce(first_attempt,now()),state='uncertain',
     next_attempt=now()+interval '1 minute'*(ARRAY[1,5,20,60])[attempts+1]+interval '1 second'*random()*5
    FROM candidate WHERE m.id=candidate.id RETURNING m.*`,
      [pilot],
    );
    if (job)
      await audit(
        c,
        randomUUID(),
        job.workspace_id,
        null,
        "mail.attempted",
        job.id,
      );
    return job;
  });
}
export async function dispatch(
  db: Pool,
  provider: Pick<MailProvider, "send">,
  store?: ObjectStore,
) {
  const job = await claim(db);
  if (!job) return null;
  const blocked = await db.query(
    "SELECT reason FROM mail_suppression WHERE workspace_id=$1 AND recipient=$2",
    [job.workspace_id, job.payload.to],
  );
  let attachments;
  if (job.payload.files) {
    try {
      attachments = await deliveryFiles(db, job, job.payload.files, store);
    } catch {
      return { id: job.id, state: "uncertain" };
    }
  }
  if (blocked.rowCount || attachments === null) {
    await db.query(
      "UPDATE mail_outbox SET state='suppressed',next_attempt=NULL WHERE id=$1 AND state='uncertain' AND attempts=$2",
      [job.id, job.attempts],
    );
    return {
      id: job.id,
      state: "suppressed",
      action: blocked.rowCount
        ? advice
        : "Document unavailable. Review the reply.",
    };
  }
  let timer: NodeJS.Timeout | undefined;
  let accepted: Accepted;
  try {
    accepted = await Promise.race([
      provider.send(
        job.id,
        attachments ? { ...job.payload, attachments } : job.payload,
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("Timeout")), 5000);
      }),
    ]);
    if (
      !accepted.providerId ||
      !/^<[^<>\s@]+@[^<>\s@]+>$/.test(accepted.messageId)
    )
      throw Error("Missing receipt");
  } catch {
    return { id: job.id, state: "uncertain" };
  } finally {
    clearTimeout(timer);
  }
  return tx(db, async (c) => {
    const w = job.workspace_id;
    const result = await c.query(
      `UPDATE mail_outbox SET state='accepted',provider_id=$2,internet_id=$3,next_attempt=NULL
   WHERE id=$1 AND state='uncertain' AND attempts=$4`,
      [job.id, accepted.providerId, accepted.messageId, job.attempts],
    );
    if (!result.rowCount) return { id: job.id, state: "superseded" };
    await c.query(
      `INSERT INTO mail_links(workspace_id,mailbox,internet_id,ticket_id,message_id)
  VALUES($1,$2,$3,$4,$5)`,
      [w, job.mailbox, accepted.messageId, job.ticket_id, job.message_id],
    );
    await audit(c, randomUUID(), w, null, "mail.accepted", job.id);
    await reconcile(c, accepted.providerId, randomUUID());
    return { id: job.id, state: "accepted" };
  });
}
