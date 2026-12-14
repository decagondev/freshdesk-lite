import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { Command } from "./commands.ts";
import { tx } from "./database.ts";
import { Problem } from "./http.ts";
import { audit } from "./audit.ts";
export async function eligibility(
  c: Pool | PoolClient,
  w: string,
  member: string,
  now = new Date(),
  lock = false,
) {
  const {
    rows: [contact],
  } = await c.query(
    `SELECT m.opted_in,m.last_inbound,w.messaging_enabled
 FROM messaging_contacts m JOIN workspaces w ON w.id=m.workspace_id WHERE m.workspace_id=$1 AND m.member_id=$2 ${lock ? "FOR SHARE OF m" : ""}`,
    [w, member],
  );
  const until = contact?.last_inbound
    ? new Date(contact.last_inbound.getTime() + 86400000)
    : null;
  const reason = !contact?.messaging_enabled
    ? "Messaging disabled"
    : !contact.opted_in
      ? "No current opt-in"
      : !until || now >= until
        ? "Reply window expired"
        : null;
  return { reason, until };
}
export async function queueMessage(
  ctx: Command,
  ticket: string,
  member: string,
  message: string,
  now = new Date(),
) {
  const {
    c,
    user: { workspace_id: w },
  } = ctx;
  const { reason } = await eligibility(c, w, member, now, true);
  if (reason) throw new Problem(409, reason);
  const result = await c.query(
    `INSERT INTO messaging_outbox(workspace_id,message_id,member_id,conversation)
 SELECT workspace_id,$4,member_id,conversation FROM messaging_threads WHERE workspace_id=$1 AND ticket_id=$2 AND member_id=$3`,
    [w, ticket, member, message],
  );
  if (!result.rowCount) throw new Problem(409, "No current conversation");
}
export async function dispatchMessage(db: Pool, clock = () => new Date()) {
  return tx(db, async (c) => {
    const {
      rows: [ws],
    } =
      await c.query(`SELECT w.id FROM workspaces w JOIN messaging_outbox o ON o.workspace_id=w.id
 WHERE o.state='queued' ORDER BY o.queued_at,o.message_id LIMIT 1 FOR SHARE OF w SKIP LOCKED`);
    if (!ws) return null;
    const {
      rows: [job],
    } = await c.query(
      `SELECT o.*,m.body,r.channel_address FROM messaging_outbox o
 JOIN messages m ON (m.workspace_id,m.id)=(o.workspace_id,o.message_id)
 JOIN members r ON (r.workspace_id,r.id)=(o.workspace_id,o.member_id)
 WHERE o.workspace_id=$1 AND o.state='queued' ORDER BY o.queued_at,o.message_id LIMIT 1 FOR UPDATE OF o SKIP LOCKED`,
      [ws.id],
    );
    if (!job) return null;
    const { workspace_id: w, message_id: id } = job;
    const { reason } = await eligibility(c, w, job.member_id, clock(), true);
    const state = reason ? "blocked" : "sent";
    if (!reason)
      await c.query(
        `INSERT INTO simulated_messages(workspace_id,message_id,conversation,recipient,body)
 VALUES($1,$2,$3,$4,$5)`,
        [w, id, job.conversation, job.channel_address, job.body],
      );
    await c.query(
      "UPDATE messaging_outbox SET state=$3,reason=$4 WHERE workspace_id=$1 AND message_id=$2",
      [w, id, state, reason],
    );
    await audit(c, randomUUID(), w, null, "messaging." + state, id);
    return state;
  });
}
export async function configureMessaging(
  db: Pool,
  workspace: string,
  enabled: boolean,
) {
  return tx(db, async (c) => {
    const {
      rows: [workspaceRow],
    } = await c.query(
      "UPDATE workspaces SET messaging_enabled=$2 WHERE slug=$1 RETURNING id",
      [workspace, enabled],
    );
    if (!workspaceRow) throw new Problem(404, "Unknown workspace");
    const w = workspaceRow.id;
    if (!enabled)
      await c.query(
        "UPDATE messaging_outbox SET state='blocked',reason='Messaging disabled' WHERE workspace_id=$1 AND state='queued'",
        [w],
      );
    await audit(
      c,
      randomUUID(),
      w,
      null,
      enabled ? "messaging.enabled" : "messaging.disabled",
      w,
    );
  });
}
