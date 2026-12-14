import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { createHash } from "node:crypto";
import { z } from "zod";
import { actor } from "./identity.ts";
import { tx } from "./database.ts";
import { Problem } from "./http.ts";
import { command } from "./commands.ts";
import { audit } from "./audit.ts";
import { postMessage } from "./tickets.ts";
export const chatDigest = (id: string) =>
  createHash("sha256").update(id).digest("hex");
export async function staffed(c: PoolClient, w: string) {
  return !!(
    await c.query(
      `SELECT 1 FROM chat_presence p JOIN members m ON (m.workspace_id,m.id)=(p.workspace_id,p.member_id)
 WHERE p.workspace_id=$1 AND p.available_until>now() AND m.active AND staff_can_read(m.workspace_id,m.id,NULL,NULL) AND m.role IN ('admin','agent') LIMIT 1`,
      [w],
    )
  ).rowCount;
}
export function chat(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/chat";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    const {
      rows: [status],
    } = await db.query(
      `SELECT staff_can_read($1,$2,NULL,NULL) AS intake, EXISTS(SELECT 1 FROM chat_presence WHERE workspace_id=$1 AND member_id=$2 AND available_until>now()) AS available,
 (SELECT json_agg(json_build_object('id',t.id,'number',t.number,'version',t.version) ORDER BY t.updated_at DESC) FROM chat_sessions s
 JOIN tickets t ON (t.workspace_id,t.id)=(s.workspace_id,s.ticket_id)
 WHERE s.workspace_id=$1 AND staff_can_read(t.workspace_id,$2,t.group_id,t.assignee_id) AND s.ended_at IS NULL AND s.expires_at>now() AND t.status<>'closed') AS active`,
      [user.workspace_id, user.id],
    );
    return status;
  });
  app.post(path, async (req) => {
    const input = z.object({ available: z.boolean() }).strict().parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "chat.presence",
      input,
      async ({ c, user, trace }) => {
        if (
          input.available &&
          !(
            await c.query("SELECT staff_can_read($1,$2,NULL,NULL) AS allowed", [
              user.workspace_id,
              user.id,
            ])
          ).rows[0].allowed
        )
          throw new Problem(
            403,
            "Chat intake requires access to unassigned requests.",
          );
        await c.query(
          `INSERT INTO chat_presence(workspace_id,member_id,available_until) VALUES($1,$2,now()+$3::int*interval '1 minute')
 ON CONFLICT(workspace_id,member_id) DO UPDATE SET available_until=excluded.available_until`,
          [user.workspace_id, user.id, input.available ? 15 : 0],
        );
        await audit(
          c,
          trace,
          user.workspace_id,
          user.id,
          input.available ? "chat.available" : "chat.away",
          user.id,
        );
        return input;
      },
    );
  });
  const base = z.object({ session: z.uuid() }).strict();
  app.post("/v1/widget/chat", async (req) => {
    const input = z
      .discriminatedUnion("action", [
        base.extend({
          action: z.literal("read"),
          after: z.number().int().min(0).max(2147483647),
        }),
        base.extend({
          action: z.literal("send"),
          client: z.uuid(),
          body: z
            .string()
            .trim()
            .min(1)
            .max(10000)
            .refine((s) => !s.includes("\0")),
        }),
        base.extend({ action: z.literal("end") }),
      ])
      .parse(req.body);
    return tx(db, async (c) => {
      const {
        rows: [row],
      } = await c.query(
        `SELECT m.workspace_id,m.id,m.name,m.role,w.slug AS workspace,t.id AS ticket,t.status,s.ended_at
 FROM chat_sessions s JOIN tickets t ON (t.workspace_id,t.id)=(s.workspace_id,s.ticket_id)
 JOIN members m ON (m.workspace_id,m.id)=(t.workspace_id,t.requester_id)
 JOIN workspaces w ON w.id=m.workspace_id
 WHERE s.digest=$1 AND s.expires_at>now() AND m.active AND m.role='requester' FOR UPDATE OF s,t`,
        [chatDigest(input.session)],
      );
      if (!row) throw new Problem(410, "Chat expired. Continue in the portal.");
      const w = row.workspace_id,
        id = row.ticket;
      if (input.action === "end") {
        if (!row.ended_at) {
          await c.query(
            "UPDATE chat_sessions SET ended_at=now() WHERE workspace_id=$1 AND ticket_id=$2",
            [w, id],
          );
          await audit(c, req.id, w, row.id, "chat.ended", id);
        }
        return { ended: true };
      }
      if (row.ended_at || row.status === "closed")
        throw new Problem(410, "Chat ended. Continue in the portal.");
      if (input.action === "read") {
        const { rows } = await c.query(
          `SELECT id,body,CASE WHEN author_id=$3 THEN 'You' ELSE 'Support' END AS author FROM messages
 WHERE workspace_id=$1 AND ticket_id=$2 AND visibility='public' ORDER BY seq LIMIT 50 OFFSET $4`,
          [w, id, row.id, input.after],
        );
        return {
          messages: rows,
          cursor: input.after + rows.length,
          staffed: await staffed(c, w),
        };
      }
      const {
        rows: [prior],
      } = await c.query(
        `SELECT m.id,m.body FROM chat_acks a JOIN messages m ON (m.workspace_id,m.id)=(a.workspace_id,a.message_id)
 WHERE a.workspace_id=$1 AND a.ticket_id=$2 AND a.client_id=$3`,
        [w, id, input.client],
      );
      if (prior) {
        if (prior.body !== input.body)
          throw new Problem(
            409,
            "Message was already accepted with other text.",
          );
        return { ack: prior.id };
      }
      const result = await postMessage(
        { c, user: row, trace: req.id },
        id,
        input.body,
        false,
      );
      if (!("message_id" in result))
        throw new Problem(409, "Conversation changed.");
      await c.query(
        "INSERT INTO chat_acks(workspace_id,ticket_id,client_id,message_id) VALUES($1,$2,$3,$4)",
        [w, id, input.client, result.message_id],
      );
      return { ack: result.message_id };
    });
  });
}
