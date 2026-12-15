import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "./identity.ts";
import { ticketId } from "./lifecycle.ts";
import { missing } from "./http.ts";

const destination = z.enum(["notes", "replies"]);
const input = z.union([
  z.strictObject({
    destination,
    query: z
      .string()
      .trim()
      .max(120)
      .regex(/^[^\0]*$/),
  }),
  z.strictObject({
    destination,
    id: z.uuid(),
    revision: z.number().int().positive(),
    reviewed: z.literal(true),
  }),
]);

// The destination selects the collection. Never accept supplied text or a
// client-selected workspace, and never cache a previous read as a receipt.
export function references(app: FastifyInstance, db: Pool) {
  app.post("/v1/agent/tickets/:id/guidance", async (req) => {
    const staff = await actor(db, req, ["admin", "agent"]);
    const id = ticketId(req.params);
    const data = input.parse(req.body);
    const collection =
      data.destination === "notes" ? "guides_for($1,$2)" : "published_articles";
    const search = "query" in data;
    const {
      rows: [access],
    } = await db.query(
      `
 SELECT (SELECT coalesce(json_agg(found),'[]'::json) FROM (
 SELECT id,revision,title,left(body,600) AS excerpt,length(body)>600 AS truncated
 FROM ${collection} WHERE workspace_id=$1 AND
 ${search ? "(strpos(lower(title),lower($4))>0 OR strpos(lower(body),lower($4))>0)" : "id=$4 AND revision=$5"}
 ORDER BY title,id LIMIT 20) AS found) AS matches
 FROM tickets t WHERE t.workspace_id=$1 AND t.id=$3 AND t.status<>'closed'
 AND staff_can_read(t.workspace_id,$2,t.group_id,t.assignee_id)`,
      [
        staff.workspace_id,
        staff.id,
        id,
        ...(search ? [data.query] : [data.id, data.revision]),
      ],
    );
    if (!access) missing();
    if (search) return access.matches;
    const item = access.matches[0] ?? missing();
    return { destination: data.destination, ...item };
  });
}
