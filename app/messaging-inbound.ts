import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import type { Pool } from "pg";
import { tx } from "./database.ts";
import { audit } from "./audit.ts";
import { Problem } from "./http.ts";
import { createTicket, postMessage } from "./tickets.ts";
const key = z.string().regex(/^[A-Za-z0-9@_.:-]{1,120}$/);
const envelope = z
  .object({ providerId: key, sender: key, verified: z.literal(true) })
  .strict();
const event = z.discriminatedUnion("kind", [
  envelope.extend({ kind: z.enum(["opt_in", "opt_out"]) }),
  envelope.extend({
    kind: z.literal("message"),
    conversation: key,
    text: z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .refine((s) => !s.includes("\0")),
  }),
]);
// Only a local simulator can call this boundary. No public provider endpoint.
export async function receiveMessage(
  db: Pool,
  workspace: string,
  input: unknown,
  clock = () => new Date(),
) {
  const data = event.parse(input);
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(data))
    .digest("hex");
  return tx(db, async (c) => {
    const {
      rows: [ws],
    } = await c.query(
      "SELECT id,messaging_enabled FROM workspaces WHERE slug=$1 FOR NO KEY UPDATE",
      [workspace],
    );
    if (!ws) throw new Problem(404, "Unknown workspace");
    const w = ws.id,
      trace = randomUUID();
    const {
      rows: [prior],
    } = await c.query(
      "SELECT ticket_id,fingerprint FROM messaging_events WHERE workspace_id=$1 AND provider_id=$2",
      [w, data.providerId],
    );
    if (prior) {
      if (prior.fingerprint !== fingerprint)
        throw new Problem(409, "Conflicting event");
      return { ticket: prior.ticket_id, duplicate: true };
    }
    if (!ws.messaging_enabled && data.kind !== "opt_out")
      throw new Problem(409, "Messaging disabled");
    const {
      rows: [user],
    } = await c.query(
      `INSERT INTO members(workspace_id,email,name,role,active,channel,channel_address)
 VALUES($1,$2,'Messaging contact','requester',false,'local-messaging',$3)
 ON CONFLICT(workspace_id,channel,channel_address) DO UPDATE SET channel_address=excluded.channel_address
 RETURNING id,workspace_id,name,role`,
      [w, randomUUID() + "@channel.invalid", data.sender],
    );
    await c.query(
      "INSERT INTO messaging_contacts(workspace_id,member_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [w, user.id],
    );
    let ticket: string | null = null;
    if (data.kind === "message") {
      const {
        rows: [link],
      } = await c.query(
        "SELECT member_id,ticket_id FROM messaging_threads WHERE workspace_id=$1 AND conversation=$2",
        [w, data.conversation],
      );
      if (link && link.member_id !== user.id)
        throw new Problem(409, "Conversation belongs to another identity");
      const ctx = { c, user, trace };
      const result = link
        ? await postMessage(ctx, link.ticket_id, data.text, false)
        : await createTicket(
            ctx,
            { subject: "Messaging enquiry", body: data.text },
            null,
            "messaging",
          );
      ticket = result.id;
      await c.query(
        `INSERT INTO messaging_threads(workspace_id,member_id,conversation,ticket_id) VALUES($1,$2,$3,$4)
 ON CONFLICT(workspace_id,conversation) DO UPDATE SET ticket_id=excluded.ticket_id`,
        [w, user.id, data.conversation, ticket],
      );
      await c.query(
        "UPDATE messaging_contacts SET last_inbound=$3 WHERE workspace_id=$1 AND member_id=$2",
        [w, user.id, clock()],
      );
    }
    if (data.kind !== "message" || data.text.toUpperCase() === "STOP") {
      await c.query(
        "UPDATE messaging_contacts SET opted_in=$3 WHERE workspace_id=$1 AND member_id=$2",
        [w, user.id, data.kind === "opt_in"],
      );
      if (data.kind !== "opt_in")
        await c.query(
          "UPDATE messaging_outbox SET state='blocked',reason='Opted out' WHERE workspace_id=$1 AND member_id=$2 AND state='queued'",
          [w, user.id],
        );
    }
    await c.query(
      "INSERT INTO messaging_events(workspace_id,provider_id,fingerprint,member_id,ticket_id) VALUES($1,$2,$3,$4,$5)",
      [w, data.providerId, fingerprint, user.id, ticket],
    );
    await audit(c, trace, w, null, "messaging." + data.kind, ticket ?? user.id);
    return { ticket, duplicate: false };
  });
}
