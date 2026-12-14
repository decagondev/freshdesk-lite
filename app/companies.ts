import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { command } from "./commands.ts";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { Problem } from "./http.ts";
export async function checkCompany(c: PoolClient, w: string, id: string) {
  const company = await c.query(
    "SELECT id FROM companies WHERE workspace_id=$1 AND id=$2 FOR SHARE",
    [w, id],
  );
  if (!company.rowCount)
    throw new Problem(422, "Choose a company in this workspace.");
}
const name = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^\0\r\n]+$/);
const version = z.number().int().positive();
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name }).strict(),
  z
    .object({ action: z.literal("rename"), name, version, id: z.uuid() })
    .strict(),
  z
    .object({
      action: z.literal("associate"),
      id: z.uuid(),
      version,
      company: z.uuid().nullable(),
    })
    .strict(),
]);
export function companies(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/companies";
  app.get(path, async (req) => {
    const user = await actor(db, req, ["agent", "admin"]);
    return (
      await db.query(
        "SELECT id,name,version FROM companies WHERE workspace_id=$1 ORDER BY lower(name),id",
        [user.workspace_id],
      )
    ).rows;
  });
  app.post(path, async (req) => {
    const input = schema.parse(req.body);
    return command(
      db,
      req,
      ["agent", "admin"],
      "company.write",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        if (input.action === "associate") {
          if (input.company) await checkCompany(c, w, input.company);
          const {
            rows: [contact],
          } = await c.query(
            "UPDATE contacts SET company_id=$4,version=version+1 WHERE workspace_id=$1 AND id=$2 AND version=$3 RETURNING id,version",
            [w, input.id, input.version, input.company],
          );
          if (!contact)
            throw new Problem(
              409,
              "Contact changed. Review the current record.",
            );
          await audit(
            c,
            trace,
            w,
            user.id,
            "contact.company_changed",
            contact.id,
          );
          return contact;
        }
        try {
          const {
            rows: [company],
          } =
            input.action === "create"
              ? await c.query(
                  "INSERT INTO companies(workspace_id,name) VALUES($1,$2) RETURNING id,version",
                  [w, input.name],
                )
              : await c.query(
                  "UPDATE companies SET name=$4,version=version+1 WHERE workspace_id=$1 AND id=$2 AND version=$3 RETURNING id,version",
                  [w, input.id, input.version, input.name],
                );
          if (!company)
            throw new Problem(409, "Company changed. Refresh the directory.");
          await audit(
            c,
            trace,
            w,
            user.id,
            input.action === "create" ? "company.created" : "company.renamed",
            company.id,
          );
          return company;
        } catch (error) {
          if ((error as { code?: string }).code === "23505")
            throw new Problem(409, "Company name already in use.");
          throw error;
        }
      },
    );
  });
}
