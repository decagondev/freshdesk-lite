import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { tx } from "../database.ts";
import { audit } from "../audit.ts";
import { Problem } from "../http.ts";
import { recordFeedback } from "./feedback.ts";

const key = z.string().regex(/^[A-Za-z0-9._:-]{1,160}$/);
const event = z
  .object({
    account: z.literal("local"),
    eventId: key,
    providerId: key,
    recipient: z.email(),
  })
  .strict();
export function signature(secret: Buffer, bytes: Buffer) {
  return createHmac("sha256", secret).update(bytes).digest("hex");
}
export function mailEvents(app: FastifyInstance, db: Pool, secret: Buffer) {
  app.register(async (scoped) => {
    scoped.removeContentTypeParser("application/json");
    scoped.addContentTypeParser(
      "application/json",
      { parseAs: "buffer" },
      (_req, body, done) => done(null, body),
    );
    scoped.addHook("preHandler", async (req) => {
      const raw = req.body as Buffer;
      const supplied = req.headers["x-local-signature"];
      if (
        typeof supplied !== "string" ||
        !/^[a-f0-9]{64}$/.test(supplied) ||
        !timingSafeEqual(
          Buffer.from(supplied),
          Buffer.from(signature(secret, raw)),
        )
      )
        throw new Problem(403, "Unverified event");
      let input;
      try {
        input = JSON.parse(raw.toString());
      } catch {
        throw new Problem(400, "Invalid event");
      }
      req.body = input;
    });
    scoped.post("/v1/local/feedback", async (req, res) => {
      await recordFeedback(db, req.body, req.id);
      return res.code(202).send({ received: true });
    });
    scoped.post("/v1/local/inbound", async (req, res) => {
      const { account, eventId, providerId, recipient } = event.parse(req.body);
      await tx(db, async (c) => {
        const envelope = recipient.toLowerCase();
        const {
          rows: [route],
        } = await c.query(
          `SELECT r.workspace_id,r.mailbox,b.active FROM mailbox_routes r
 JOIN mailboxes b ON (r.workspace_id,r.mailbox)=(b.workspace_id,b.address)
 WHERE r.recipient=$1 FOR SHARE OF b`,
          [envelope],
        );
        const {
          rows: [receipt],
        } = await c.query(
          `INSERT INTO mail_events(account,event_id,provider_id,workspace_id)
    VALUES($1,$2,$3,$4)
    ON CONFLICT DO NOTHING RETURNING workspace_id`,
          [account, eventId, providerId, route?.workspace_id ?? null],
        );
        if (!receipt?.workspace_id) return;
        const w = receipt.workspace_id;
        if (!route.active)
          throw new Problem(503, "Mailbox paused. Retry later.");
        if (
          !(
            await c.query(
              "SELECT 1 FROM workspaces WHERE id=$1 AND mail_route",
              [w],
            )
          ).rowCount
        )
          throw new Problem(503, "Route paused. Retry later.");
        const {
          rows: [job],
        } = await c.query(
          `INSERT INTO inbound_mail(workspace_id,account,provider_id,mailbox,envelope_recipient)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
          [w, account, providerId, route.mailbox, envelope],
        );
        if (job) await audit(c, req.id, w, null, "mail.queued", job.id);
      });
      return res.code(202).send({ received: true });
    });
  });
}
