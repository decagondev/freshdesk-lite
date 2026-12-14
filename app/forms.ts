import type { Field } from "./fields.ts";
import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import type { FastifyInstance } from "fastify";
import { command, type Command } from "./commands.ts";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { Problem } from "./http.ts";

const version = z.number().int().nonnegative();
const form = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\r\n\0]+$/),
  position: z.number().int().min(1).max(999),
  instructions: z
    .string()
    .trim()
    .max(500)
    .regex(/^[^\0]*$/),
  layout: z.enum(["subject-first", "message-first"]),
});
export type Form = z.infer<typeof form> & { id: string; active: boolean };
export type Forms = {
  version: number;
  default_type_id: string | null;
  types: Form[];
  fields: Field[];
};
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), version, form }),
  z.strictObject({
    action: z.literal("update"),
    version,
    id: z.uuid(),
    active: z.boolean(),
    form,
  }),
  z.strictObject({
    action: z.literal("default"),
    version,
    id: z.uuid().nullable(),
  }),
]);
export async function forms(db: Pool | PoolClient, w: string) {
  return (
    await db.query<Forms>(
      `SELECT form_version AS version,default_type_id,
 COALESCE((SELECT json_agg(to_jsonb(t)-'workspace_id' ORDER BY t.position,lower(t.name),t.id) FROM ticket_types t WHERE t.workspace_id=w.id),'[]') AS types,
 COALESCE((SELECT json_agg(f.definition||jsonb_build_object('id',f.id,'type_id',f.type_id) ORDER BY (f.definition->>'position')::int,lower(f.definition->>'label'),f.id)
 FROM ticket_fields f WHERE f.workspace_id=w.id),'[]') AS fields
 FROM workspaces w WHERE id=$1`,
      [w],
    )
  ).rows[0];
}
export async function lockForm(c: PoolClient, w: string, expected: number) {
  const {
    rows: [row],
  } = await c.query(
    "SELECT form_version FROM workspaces WHERE id=$1 FOR UPDATE",
    [w],
  );
  if (row.form_version !== expected)
    throw new Problem(409, "Form changed. Refresh before publishing.");
}
export async function publishForm({ c, user, trace }: Command, target: string) {
  const w = user.workspace_id;
  await c.query(
    "UPDATE workspaces SET form_version=form_version+1 WHERE id=$1",
    [w],
  );
  const definition = await forms(c, w);
  await c.query(
    "INSERT INTO form_revisions(workspace_id,version,definition,actor_id) VALUES($1,$2,$3,$4)",
    [w, definition.version, definition, user.id],
  );
  await audit(c, trace, w, user.id, "form.published", target);
  return definition;
}
export function formRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/forms";
  app.get(path, async (req) =>
    forms(db, (await actor(db, req, ["admin"])).workspace_id),
  );
  app.post(path, async (req) => {
    const data = schema.parse(req.body);
    return command(db, req, ["admin"], "form.publish", data, async (ctx) => {
      const { c, user } = ctx,
        w = user.workspace_id;
      await lockForm(c, w, data.version);
      if (data.action === "default") {
        const changed = await c.query(
          `UPDATE workspaces SET default_type_id=$2 WHERE id=$1 AND
 ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM ticket_types WHERE workspace_id=$1 AND id=$2 AND active))`,
          [w, data.id],
        );
        if (!changed.rowCount)
          throw new Problem(422, "Choose an active type or the simple form.");
        return publishForm(ctx, data.id ?? w);
      }
      const { name, position, instructions, layout } = data.form;
      const values = [w, name, position, instructions, layout];
      try {
        const {
          rows: [type],
        } =
          data.action === "create"
            ? await c.query(
                "INSERT INTO ticket_types(workspace_id,name,position,instructions,layout) VALUES($1,$2,$3,$4,$5) RETURNING id",
                values,
              )
            : await c.query(
                `UPDATE ticket_types SET name=$2,position=$3,instructions=$4,layout=$5,active=$7
 WHERE workspace_id=$1 AND id=$6 AND ($7 OR NOT EXISTS(SELECT 1 FROM workspaces WHERE id=$1 AND default_type_id=$6)) RETURNING id`,
                [...values, data.id, data.active],
              );
        if (!type)
          throw new Problem(
            422,
            "Choose a different default before retiring this type.",
          );
        return publishForm(ctx, type.id);
      } catch (error) {
        if ((error as { code?: string }).code === "23505")
          throw new Problem(409, "Type name already in use.");
        throw error;
      }
    });
  });
}
