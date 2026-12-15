import { checkParts, type FileRef } from "../files/mail.ts";
import { admit, possibleAutomation } from "./intake.ts";
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { tx } from "../database.ts";
import { saveImage, type Scanned } from "../attachments.ts";
import { recordParticipants, type Participant } from "./participants.ts";
import { rosterLock } from "../assignment.ts";
import { audit } from "../audit.ts";
import { createTicket, postMessage } from "../tickets.ts";
import type { Actor } from "../identity.ts";

type Content = {
  address: string | null;
  participants?: Participant[];
  attachment?: Scanned;
  files?: FileRef[];
  subject: string;
  text: string;
  headers: { name: string; value: string }[];
};
export type Inbound = {
  id: string;
  workspace_id: string;
  mailbox: string;
  content: Content;
};
const token = /<[^<>\s@]+@[^<>\s@]+>/g;
function parse(content: Content, mailbox: string) {
  const get = (name: string) =>
    content.headers.filter((h) => h.name === name).map((h) => h.value.trim());
  const ids = get("message-id");
  const chain = [...get("in-reply-to"), ...get("references")];
  const parents = [...new Set(chain.flatMap((h) => h.match(token) ?? []))];
  const hints = [
    ...new Set(
      Array.from(content.subject.matchAll(/#([1-9]\d*)\b/g), (m) => m[1]),
    ),
  ];
  const automated =
    content.address === mailbox ||
    get("return-path").includes("<>") ||
    get("auto-submitted").some((v) => !/^no(?:;|$)/i.test(v)) ||
    get("x-autoreply").length > 0 ||
    get("x-autorespond").length > 0 ||
    get("precedence").some((v) => /^(bulk|junk|list)$/i.test(v)) ||
    get("content-type").some((v) => /^multipart\/report/i.test(v)) ||
    get("x-auto-response-suppress").length > 0;
  const invalid =
    ids.length !== 1 ||
    ids[0].length > 500 ||
    ids[0].replace(token, "") !== "" ||
    ids[0].match(token)?.length !== 1 ||
    chain.some((v) => !v || v.replace(token, "").trim()) ||
    parents.length > 100 ||
    hints.length > 1;
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        content.address,
        content.subject,
        content.text,
        parents,
        ...(content.participants?.length
          ? [content.participants.map((p) => [p.kind, p.address])]
          : []),
        ...(content.files
          ? [content.files.map((f) => [f.name, f.mime, f.bytes, f.digest])]
          : []),
        ...(content.attachment
          ? [content.attachment.status, content.attachment.clean]
          : []),
      ]),
    )
    .digest("hex");
  return {
    internetId: ids[0],
    parents,
    hint: hints[0],
    automated,
    invalid,
    fingerprint,
  };
}
async function contact(c: PoolClient, row: Inbound): Promise<Actor> {
  const { workspace_id: w, mailbox, content } = row;
  const {
    rows: [actor],
  } = await c.query(
    `INSERT INTO members (workspace_id,email,name,role,active,channel,channel_address)
 VALUES($1,$2,$3,'requester',false,$4,$3)
 ON CONFLICT(workspace_id,channel,channel_address) DO UPDATE SET channel_address=excluded.channel_address
 RETURNING id,name,role,workspace_id,(SELECT slug FROM workspaces WHERE id=$1) AS workspace`,
    [w, randomUUID() + "@channel.invalid", content.address, "email:" + mailbox],
  );
  return actor;
}
export async function routeMail(
  c: PoolClient,
  row: Inbound,
  trace: string,
  review?: number | "new",
  now: () => Date = () => new Date(),
) {
  const { workspace_id: w, mailbox, content } = row;
  const { internetId, parents, hint, automated, invalid, fingerprint } = parse(
    content,
    mailbox,
  );
  if (
    automated ||
    (
      await c.query(
        "SELECT 1 FROM mailbox_routes WHERE recipient=$1 AND workspace_id=$2",
        [content.address, w],
      )
    ).rowCount
  )
    return { state: "ignored", reason: "automated" };
  if (!content.address || invalid)
    return { state: "held", reason: "ambiguous_headers" };
  if (possibleAutomation(content.address, content.subject))
    return { state: "held", reason: "possible_automation" };
  await rosterLock(c, w, false);
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    w + mailbox + internetId,
  ]);
  const {
    rows: [seen],
  } = await c.query(
    "SELECT fingerprint FROM mail_links WHERE workspace_id=$1 AND mailbox=$2 AND internet_id=$3",
    [w, mailbox, internetId],
  );
  if (seen)
    return seen.fingerprint === fingerprint
      ? { state: "ignored", reason: "duplicate" }
      : { state: "held", reason: "id_conflict" };
  const { rows } = await c.query(
    `SELECT t.id,t.number,t.status,t.mailbox,m.channel,m.channel_address
 FROM tickets t JOIN members m ON (m.workspace_id,m.id)=(t.workspace_id,t.requester_id)
 WHERE t.workspace_id=$1 AND t.source='email' AND (($4::int IS NOT NULL AND t.number=$4) OR ($4 IS NULL AND t.id IN (SELECT ticket_id FROM mail_links
 WHERE workspace_id=$1 AND mailbox=$2 AND internet_id=ANY($3::text[])))) ORDER BY t.id FOR UPDATE OF t`,
    [
      w,
      mailbox,
      review === "new" ? [] : parents,
      typeof review === "number" ? review : null,
    ],
  );
  // A reply may reference both the old conversation and its survivor.
  // Collapse only reviewed aliases. Every matched mailbox and sender must agree.
  const match = rows[0];
  let approvedHint = !hint || rows.some((r) => String(r.number) === hint);
  if (!approvedHint && match) {
    // Mail apps may retain the duplicate number after dropping earlier References.
    approvedHint = Boolean(
      (
        await c.query(
          `SELECT 1 FROM tickets hint
    JOIN case_merges m ON m.workspace_id=hint.workspace_id AND hint.id IN (m.duplicate_id,m.survivor_id)
    WHERE m.workspace_id=$1 AND hint.number::text=$2 AND $3::uuid IN (m.duplicate_id,m.survivor_id)`,
          [w, hint, match.id],
        )
      ).rowCount,
    );
  }
  if (rows.length > 1) {
    const routes = await c.query(
      "SELECT duplicate_id,survivor_id FROM case_merges WHERE workspace_id=$1 AND duplicate_id=ANY($2::uuid[])",
      [w, rows.map((r) => r.id)],
    );
    const targets = new Map(
      routes.rows.map((r) => [r.duplicate_id, r.survivor_id]),
    );
    if (new Set(rows.map((r) => targets.get(r.id) ?? r.id)).size !== 1)
      return { state: "held", reason: "uncertain_thread" };
  }
  if (
    review === "new"
      ? false
      : !review && parents.length === 0
        ? hint || /^(?:re|fw|fwd)\s*:/i.test(content.subject)
        : !match ||
          rows.some(
            (r) =>
              r.mailbox !== mailbox ||
              r.channel !== "email:" + mailbox ||
              r.channel_address !== content.address,
          ) ||
          (!review && !approvedHint)
  )
    return { state: "held", reason: "uncertain_thread" };
  const {
    rows: [box],
  } = await c.query(
    "SELECT address FROM mailboxes WHERE workspace_id=$1 AND address=$2",
    [w, mailbox],
  );
  if (!box) return { state: "held", reason: "mailbox_unavailable" };
  if (content.files && !(await checkParts(c, row, content.files)))
    return { state: "held", reason: "file_unavailable" };
  if (!(await admit(c, row, now)))
    return { state: "held", reason: "sender_burst" };
  const ctx = { c, user: await contact(c, row), trace };
  const result = match
    ? await postMessage(ctx, match.id, content.text, false)
    : await createTicket(
        ctx,
        { subject: content.subject, body: content.text },
        null,
        "email",
        mailbox,
      );
  const reason = !match
    ? "new"
    : match.id !== result.id &&
        (
          await c.query(
            "SELECT 1 FROM case_merges WHERE workspace_id=$1 AND duplicate_id=$2 AND survivor_id=$3",
            [w, match.id, result.id],
          )
        ).rowCount
      ? "append"
      : match.status === "closed"
        ? "followup"
        : match.status === "open"
          ? "append"
          : "reopen";
  const {
    rows: [linked],
  } = await c.query(
    `INSERT INTO mail_links(workspace_id,mailbox,internet_id,ticket_id,message_id,fingerprint)
  SELECT $1,$2,$3,$4,id,$5 FROM messages WHERE workspace_id=$1 AND ticket_id=$4 ORDER BY seq DESC LIMIT 1 RETURNING message_id`,
    [w, mailbox, internetId, result.id, fingerprint],
  );
  await recordParticipants(c, w, linked.message_id, content.participants ?? []);
  if (content.files) {
    await c.query(
      "UPDATE private_objects SET message_id=$3 WHERE workspace_id=$1 AND inbound_id=$2 AND id=ANY($4::uuid[])",
      [w, row.id, linked.message_id, content.files.map((f) => f.id)],
    );
    for (const file of content.files)
      await audit(c, trace, w, null, "files.received", file.id);
  }
  if (content.attachment)
    await saveImage(c, w, linked.message_id, content.attachment);
  return { state: "processed", reason, ticketId: result.id };
}
export async function threadNext(db: Pool, now: () => Date = () => new Date()) {
  return tx(db, async (c) => {
    const {
      rows: [item],
    } = await c.query<Inbound>(`SELECT * FROM inbound_mail WHERE state='ready'
    ORDER BY received_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`);
    if (!item) return null;
    const trace = randomUUID();
    const result = await routeMail(c, item, trace, undefined, now);
    await c.query(
      "UPDATE inbound_mail SET state=$2,reason=$3,ticket_id=$4 WHERE id=$1",
      [item.id, result.state, result.reason, result.ticketId ?? null],
    );
    await audit(
      c,
      trace,
      item.workspace_id,
      null,
      "mail." + result.state,
      item.id,
    );
    return result;
  });
}
