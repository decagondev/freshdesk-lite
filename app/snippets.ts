import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { actor } from "./identity.ts";
import { command } from "./commands.ts";
import { audit } from "./audit.ts";
import { Problem, missing } from "./http.ts";

export const placeholders = /\{\{(requester|number|agent)\}\}/g;
const label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\0\r\n]+$/);
const content = z
  .object({
    name: label,
    folder: label,
    body: z
      .string()
      .trim()
      .min(1)
      .max(5000)
      .refine((s) => !s.includes("\0")),
  })
  .strict();
const edit = z.object({ id: z.uuid(), version: z.number().int().positive() });
const operation = z.discriminatedUnion("action", [
  content.extend({
    action: z.literal("create"),
    scope: z.enum(["personal", "team"]),
  }),
  content.extend({ ...edit.shape, action: z.literal("update") }),
  edit.extend({ action: z.literal("archive") }).strict(),
]);

export function renderSnippet(
  row: { requester: string | null; number: number; body: string },
  user: { name: string },
) {
  const values = {
    number: String(row.number),
    requester: row.requester as string | null,
    agent: user.name,
  };
  const text = String(row.body).replace(
    placeholders,
    (_, key: keyof typeof values) => {
      const value = values[key]?.trim();
      if (!value)
        throw new Problem(
          422,
          "Missing " + key + " name. Choose a different saved reply.",
        );
      return value;
    },
  );
  return text;
}
export function snippets(app: FastifyInstance, db: Pool) {
  app.get("/v1/agent/snippets", async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    return (
      await db.query(
        `SELECT id,version,name,folder,body,
   CASE WHEN owner_id IS NULL THEN 'team' ELSE 'personal' END AS scope
   FROM snippets WHERE workspace_id=$1 AND (owner_id=$2 OR owner_id IS NULL) AND NOT archived
   ORDER BY folder,name,id`,
        [user.workspace_id, user.id],
      )
    ).rows;
  });
  app.get("/v1/agent/tickets/:ticket/snippets/:snippet", async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    const { ticket, snippet } = z
      .object({ ticket: z.uuid(), snippet: z.uuid() })
      .parse(req.params);
    const {
      rows: [row],
    } = await db.query(
      `SELECT s.body,s.version,t.number,CASE WHEN m.channel IS NULL THEN m.name END AS requester
       FROM tickets t JOIN members m ON (m.workspace_id,m.id)=(t.workspace_id,t.requester_id)
       JOIN snippets s ON s.workspace_id=t.workspace_id
       WHERE t.workspace_id=$1 AND t.id=$2 AND staff_can_read(t.workspace_id,$4,t.group_id,t.assignee_id) AND s.id=$3 AND NOT s.archived AND (s.owner_id IS NULL OR s.owner_id=$4)`,
      [user.workspace_id, ticket, snippet, user.id],
    );
    if (!row) missing();
    const text = renderSnippet(row, user);
    return { text, version: row.version };
  });
  app.post("/v1/agent/snippets", async (req) => {
    const input = operation.parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "snippet.manage",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        if (
          input.action !== "archive" &&
          /[{}]/.test(input.body.replace(placeholders, ""))
        )
          throw new Problem(
            400,
            "Use only {{requester}}, {{number}} or {{agent}} placeholders.",
          );
        let row;
        if (input.action === "create") {
          if (input.scope === "team" && user.role !== "admin")
            throw new Problem(403, "Team replies require an administrator");
          row = (
            await c.query(
              `INSERT INTO snippets(workspace_id,owner_id,name,folder,body) VALUES($1,$2,$3,$4,$5) RETURNING id,version`,
              [
                w,
                input.scope === "team" ? null : user.id,
                input.name,
                input.folder,
                input.body,
              ],
            )
          ).rows[0];
        } else {
          const {
            rows: [current],
          } = await c.query(
            `SELECT version FROM snippets WHERE workspace_id=$1 AND id=$2 AND NOT archived
     AND (owner_id=$3 OR (owner_id IS NULL AND $4::boolean)) FOR UPDATE`,
            [w, input.id, user.id, user.role === "admin"],
          );
          if (!current) missing();
          if (current.version !== input.version)
            throw new Problem(409, "Reply changed. Refresh before editing.");
          const archive = input.action === "archive";
          row = (
            await c.query(
              `UPDATE snippets SET version=version+1,archived=$3,name=coalesce($4,name),folder=coalesce($5,folder),body=coalesce($6,body)
     WHERE workspace_id=$1 AND id=$2 RETURNING id,version`,
              [
                w,
                input.id,
                archive,
                archive ? null : input.name,
                archive ? null : input.folder,
                archive ? null : input.body,
              ],
            )
          ).rows[0];
        }
        await audit(c, trace, w, user.id, "snippet." + input.action, row.id);
        return row;
      },
    );
  });
}
