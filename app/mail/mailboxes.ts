import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "../identity.ts";
import { command } from "../commands.ts";
import { rosterLock } from "../assignment.ts";
import { Problem } from "../http.ts";
import { audit } from "../audit.ts";

const address = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254).endsWith(".example"));
const common = { address, group_id: z.uuid().nullable() };
const settings = z.discriminatedUnion("action", [
  z.strictObject({
    ...common,
    action: z.literal("register"),
    aliases: z.array(address).max(12),
    sender: address,
  }),
  z.strictObject({
    ...common,
    action: z.literal("update"),
    active: z.boolean(),
    version: z.number().int().positive(),
  }),
]);
export function mailboxes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/mailboxes";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]);
    return (
      await db.query(
        `SELECT b.address,b.sender,b.version,b.group_id,b.active,
   (SELECT count(*)::int FROM mail_outbox o WHERE o.workspace_id=b.workspace_id AND o.mailbox=b.address AND o.state IN ('queued','uncertain')) AS pending,
    ARRAY(SELECT r.recipient FROM mailbox_routes r WHERE r.workspace_id=b.workspace_id AND r.mailbox=b.address AND r.recipient<>b.address ORDER BY r.recipient) aliases
    FROM mailboxes b WHERE b.workspace_id=$1 ORDER BY b.address`,
        [user.workspace_id],
      )
    ).rows;
  });
  app.post(path, async (req) => {
    const input = settings.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "mailbox.configure",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        await rosterLock(c, w, false);
        if (
          input.group_id &&
          !(
            await c.query(
              "SELECT 1 FROM support_groups WHERE workspace_id=$1 AND id=$2 AND active",
              [w, input.group_id],
            )
          ).rowCount
        )
          throw new Problem(422, "Choose an active group in this workspace.");
        let version = 1;
        if (input.action === "register") {
          const routes = [input.address, ...input.aliases].sort();
          if (
            new Set(routes).size !== routes.length ||
            !routes.includes(input.sender)
          )
            throw new Problem(
              422,
              "Use unique addresses and choose a sender from this mailbox.",
            );
          try {
            await c.query(
              "INSERT INTO mailboxes(workspace_id,address,sender,group_id) VALUES($1,$2,$3,$4)",
              [w, input.address, input.sender, input.group_id],
            );
            await c.query(
              "INSERT INTO mailbox_routes(workspace_id,mailbox,recipient) SELECT $1,$2,unnest($3::text[])",
              [w, input.address, routes],
            );
          } catch (e) {
            if ((e as { code?: string }).code === "23505")
              throw new Problem(
                409,
                "One or more addresses are already registered.",
              );
            throw e;
          }
        } else {
          const updated = await c.query(
            "UPDATE mailboxes SET group_id=$3,active=$4,version=version+1 WHERE workspace_id=$1 AND address=$2 AND version=$5 RETURNING version",
            [w, input.address, input.group_id, input.active, input.version],
          );
          if (!updated.rowCount)
            throw new Problem(
              409,
              "Mailbox unavailable or changed. Refresh first.",
            );
          version = updated.rows[0].version;
        }
        await audit(c, trace, w, user.id, "mailbox." + input.action, w);
        return { address: input.address, version };
      },
    );
  });
}
