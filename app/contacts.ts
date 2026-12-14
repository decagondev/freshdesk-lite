import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { command } from "./commands.ts";
import { audit } from "./audit.ts";
import { missing, Problem } from "./http.ts";

export async function verifiedRequester(
  c: PoolClient,
  w: string,
  id: string,
  source: "portal" | "widget",
) {
  await c.query(
    `UPDATE contact_channels h SET evidence=$3 FROM contacts c
 WHERE (h.workspace_id,h.contact_id)=(c.workspace_id,c.id) AND c.workspace_id=$1 AND c.author_id=$2
 AND h.channel='portal' AND h.evidence IS NULL`,
    [w, id, source],
  );
}
const name = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^\0\r\n]+$/);
const input = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("create"),
      name,
      email: z.email().max(254).toLowerCase().nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal("rename"),
      id: z.uuid(),
      version: z.number().int().positive(),
      name,
    })
    .strict(),
]);
export function contacts(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/contacts";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    const { q, after, id } = z
      .object({
        q: z
          .string()
          .trim()
          .max(254)
          .regex(/^[^\0]*$/)
          .default(""),
        after: z.uuid().optional(),
        id: z.uuid().optional(),
      })
      .strict()
      .parse(req.query);
    const { rows } = await db.query(
      `SELECT c.id,c.name,c.version,c.author_id,c.member_id,c.company_id,
 (SELECT json_agg(json_build_object('channel',h.channel,'address',h.address,'evidence',h.evidence)
 ORDER BY h.channel,h.address) FROM contact_channels h WHERE (h.workspace_id,h.contact_id)=(c.workspace_id,c.id)) AS channels
 FROM contacts c WHERE c.workspace_id=$1 AND ($2::uuid IS NULL OR c.id=$2)
 AND ($3::uuid IS NULL OR c.id>$3) AND ($4='' OR strpos(lower(c.name),lower($4))>0 OR EXISTS(
 SELECT 1 FROM contact_channels h WHERE (h.workspace_id,h.contact_id)=(c.workspace_id,c.id)
 AND strpos(lower(h.address),lower($4))>0))
 ORDER BY c.id LIMIT 26`,
      [user.workspace_id, id ?? null, after ?? null, q],
    );
    if (id && !rows.length) missing();
    return {
      items: rows.slice(0, 25),
      next: rows.length > 25 ? rows[24].id : null,
    };
  });
  app.post(path, async (req) => {
    const change = input.parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "contact.write",
      change,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        if (change.action === "create") {
          const {
            rows: [row],
          } = await c.query(
            "INSERT INTO contacts(workspace_id,name) VALUES($1,$2) RETURNING id,version",
            [w, change.name],
          );
          if (change.email)
            await c.query(
              "INSERT INTO contact_channels(workspace_id,contact_id,channel,address) VALUES($1,$2,'email',$3)",
              [w, row.id, change.email],
            );
          await audit(c, trace, w, user.id, "contact.created", row.id);
          return row;
        }
        const {
          rows: [row],
        } = await c.query(
          "UPDATE contacts SET name=$4,version=version+1 WHERE workspace_id=$1 AND id=$2 AND version=$3 RETURNING id,version",
          [w, change.id, change.version, change.name],
        );
        if (!row)
          throw new Problem(
            409,
            "Contact changed or unavailable. Refresh the directory.",
          );
        await audit(c, trace, w, user.id, "contact.renamed", row.id);
        return row;
      },
    );
  });
}
