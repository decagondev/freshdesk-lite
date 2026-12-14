import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { actor, type Actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { command, type Command } from "./commands.ts";
import { missing, Problem } from "./http.ts";
import { ticketId } from "./lifecycle.ts";

async function review(c: Pool | PoolClient, user: Actor, id: string) {
  const w = user.workspace_id;
  const {
    rows: [person],
  } = await c.query(
    `SELECT c.id,c.name,c.version,c.author_id,c.member_id,
 (SELECT json_agg(lower(h.address) ORDER BY h.address) FROM contact_channels h
 WHERE (h.workspace_id,h.contact_id)=(c.workspace_id,c.id) AND h.evidence='mail') AS addresses
 FROM contacts c WHERE c.workspace_id=$1 AND c.id=$2`,
    [w, id],
  );
  if (!person) missing();
  const { rows: matches } = await c.query(
    `SELECT p.id,p.name,p.author_id,h.channel,h.address,h.evidence,m.active,
 CASE WHEN m.active AND m.role='requester' AND m.channel IS NULL AND h.channel='portal'
 AND h.evidence IN ('portal','widget') AND m.email=lower(h.address) THEN m.id END AS eligible
 FROM contact_channels h JOIN contacts p ON (p.workspace_id,p.id)=(h.workspace_id,h.contact_id)
 LEFT JOIN members m ON (m.workspace_id,m.id)=(p.workspace_id,p.author_id)
 WHERE p.workspace_id=$1 AND p.id<>$2 AND lower(h.address)=ANY($3::text[])
 AND (h.channel IN ('portal','email') OR h.channel LIKE 'email:%')
 ORDER BY p.id,h.channel,h.address`,
    [w, id, person.addresses ?? []],
  );
  const native =
    person.member_id !== null && person.member_id === person.author_id;
  const action = native
    ? null
    : person.member_id
      ? "unlink"
      : matches.some((m) => m.eligible)
        ? "link"
        : null;
  const snapshot = createHash("sha256")
    .update(JSON.stringify([user.id, w, person, matches]))
    .digest("hex");
  return {
    snapshot,
    action,
    member: person.member_id,
    matches,
    shared: matches.length > 1,
  };
}
async function record(
  ctx: Command,
  id: string,
  member: string,
  action: "linked" | "unlinked" | "revoked",
) {
  const { c, user, trace } = ctx;
  await c.query(
    "INSERT INTO contact_link_events(workspace_id,contact_id,member_id,actor_id,action) VALUES($1,$2,$3,$4,$5)",
    [user.workspace_id, id, member, user.id, action],
  );
  await audit(c, trace, user.workspace_id, user.id, "contact." + action, id);
}
export async function revokeLinks(ctx: Command, member: string) {
  const { c, user } = ctx;
  const params = [user.workspace_id, member];
  await c.query(
    `UPDATE contact_channels h SET evidence=NULL FROM contacts p
 WHERE (h.workspace_id,h.contact_id)=(p.workspace_id,p.id) AND p.workspace_id=$1 AND p.author_id=$2 AND h.channel='portal'`,
    params,
  );
  const { rows } = await c.query(
    `UPDATE contacts SET member_id=NULL,version=version+1
 WHERE workspace_id=$1 AND member_id=$2 AND author_id IS DISTINCT FROM $2 RETURNING id`,
    params,
  );
  for (const row of rows) await record(ctx, row.id, member, "revoked");
}
export function contactLinks(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/contacts/:id/link";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["admin"]),
      id = ticketId(req.params);
    const preview = await review(db, user, id);
    const { rows: history } = await db.query(
      `SELECT e.action,e.happened_at,a.name AS administrator,m.email
 FROM contact_link_events e JOIN members a ON (a.workspace_id,a.id)=(e.workspace_id,e.actor_id)
 JOIN members m ON (m.workspace_id,m.id)=(e.workspace_id,e.member_id)
 WHERE e.workspace_id=$1 AND e.contact_id=$2 ORDER BY e.seq DESC LIMIT 20`,
      [user.workspace_id, id],
    );
    return { ...preview, history };
  });
  app.post(path, async (req) => {
    const id = ticketId(req.params);
    const input = z
      .object({
        action: z.enum(["link", "unlink"]),
        member: z.uuid(),
        snapshot: z.string().length(64),
        confirmed: z.literal(true),
      })
      .strict()
      .parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "contact.link." + id,
      input,
      async (ctx) => {
        const { c, user } = ctx,
          w = user.workspace_id;
        if (input.action === "link")
          await c.query(
            "SELECT id FROM members WHERE workspace_id=$1 AND id=$2 FOR SHARE",
            [w, input.member],
          );
        await c.query(
          "SELECT id FROM contacts WHERE workspace_id=$1 AND id=$2 FOR UPDATE",
          [w, id],
        );
        const plan = await review(c, user, id);
        if (
          input.action !== plan.action ||
          input.snapshot !== plan.snapshot ||
          (input.action === "link"
            ? !plan.matches.some((m) => m.eligible === input.member)
            : plan.member !== input.member)
        )
          throw new Problem(
            409,
            "Match changed or unavailable. Review the current evidence.",
          );
        const link = input.action === "link";
        await c.query(
          "UPDATE contacts SET member_id=$3,version=version+1 WHERE workspace_id=$1 AND id=$2",
          [w, id, link ? input.member : null],
        );
        await record(ctx, id, input.member, link ? "linked" : "unlinked");
        return { linked: link };
      },
    );
  });
}
