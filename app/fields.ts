import { z } from "zod";
import type { Pool } from "pg";
import type { FastifyInstance } from "fastify";
import { command } from "./commands.ts";
import { checkReferences, checkTree } from "./dependencies.ts";
import { forms, lockForm, publishForm } from "./forms.ts";
import { Problem } from "./http.ts";

const label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\r\n\0]+$/);
const key = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/);
const option = z.strictObject({
  key,
  parent: key.optional(),
  retired: z.boolean().optional(),
  label,
});
const common = {
  label,
  position: z.number().int().min(1).max(999),
  visibility: z.enum(["public", "staff", "hidden"]),
  active: z.boolean(),
  filterable: z.boolean().optional(),
  requiredFor: z
    .array(z.enum(["pending", "resolved", "closed"]))
    .max(3)
    .refine((list) => new Set(list).size === list.length)
    .optional(),
};
const field = z
  .discriminatedUnion("kind", [
    z.strictObject({
      ...common,
      kind: z.literal("text"),
      maxLength: z.number().int().min(1).max(2000),
    }),
    z.strictObject({
      ...common,
      kind: z.literal("number"),
      min: z.number().nullable(),
      max: z.number().nullable(),
    }),
    z.strictObject({ ...common, kind: z.literal("date") }),
    z.strictObject({ ...common, kind: z.literal("checkbox") }),
    z.strictObject({
      ...common,
      kind: z.literal("choice"),
      parent_id: z.uuid().toLowerCase().optional(),
      options: z.array(option).min(1).max(100),
    }),
  ])
  .refine(
    (f) =>
      f.kind !== "number" || f.min === null || f.max === null || f.min <= f.max,
  )
  .refine(
    (f) =>
      f.kind !== "choice" ||
      (new Set(f.options.map((o) => o.key)).size === f.options.length &&
        new Set(f.options.map((o) => o.label.toLowerCase())).size ===
          f.options.length),
  );
const change = z.strictObject({
  version: z.number().int().nonnegative(),
  type_id: z.uuid(),
  id: z.uuid().optional(),
  field,
});
export type Definition = z.infer<typeof field>;
export type Field = Definition & { id: string; type_id: string };
export function validValue(f: Definition, value: unknown): boolean {
  switch (f.kind) {
    case "text":
      return (
        typeof value === "string" &&
        value.trim().length > 0 &&
        value.length <= f.maxLength &&
        !value.includes("\0")
      );
    case "number":
      return (
        typeof value === "number" &&
        Number.isFinite(value) &&
        (f.min === null || value >= f.min) &&
        (f.max === null || value <= f.max)
      );
    case "date":
      return z.iso.date().safeParse(value).success;
    case "checkbox":
      return typeof value === "boolean";
    case "choice":
      return f.options.some((o) => o.key === value && !o.retired);
  }
}

export function fieldRoutes(app: FastifyInstance, db: Pool) {
  app.post("/v1/admin/fields", async (req) => {
    const input = change.parse(req.body);
    return command(db, req, ["admin"], "field.publish", input, async (ctx) => {
      const { c, user } = ctx,
        w = user.workspace_id;
      await lockForm(c, w, input.version);
      const keys = [w, input.type_id];
      const type = await c.query(
        "SELECT 1 FROM ticket_types WHERE workspace_id=$1 AND id=$2 AND active",
        keys,
      );
      if (!type.rowCount)
        throw new Problem(422, "Choose an active request type.");
      const next = input.field;
      if (next.filterable && next.kind === "text")
        throw new Problem(422, "Use structured answers for queue filters.");
      if (input.id) {
        const {
          rows: [old],
        } = await c.query<{ definition: Definition }>(
          "SELECT definition FROM ticket_fields WHERE workspace_id=$1 AND type_id=$2 AND id=$3",
          [...keys, input.id],
        );
        if (!old) throw new Problem(422, "Choose a field on this form.");
        if (old.definition.kind !== next.kind)
          throw new Problem(
            422,
            "Retire this field and add a new kind separately.",
          );
        const { rows } = await c.query(
          `SELECT DISTINCT value FROM ticket_answers WHERE workspace_id=$1 AND field_id=$2
 UNION SELECT next_value FROM answer_changes WHERE workspace_id=$1 AND field_id=$2 AND $3::boolean AND next_value IS NOT NULL`,
          [w, input.id, next.kind === "choice"],
        );
        if (next.kind === "choice" && old.definition.kind === "choice")
          checkReferences(
            old.definition,
            next,
            rows.map((r) => r.value),
          );
        else if (rows.some((r) => !validValue(next, r.value)))
          throw new Problem(
            422,
            "These limits or choices would invalidate existing answers.",
          );
        if (
          rows.length &&
          next.visibility === "public" &&
          old.definition.visibility !== "public"
        )
          throw new Problem(
            422,
            "Create a separate public field to protect earlier answers.",
          );
      }
      try {
        const {
          rows: [published],
        } = input.id
          ? await c.query(
              "UPDATE ticket_fields SET definition=$3 WHERE workspace_id=$1 AND type_id=$2 AND id=$4 RETURNING id",
              [...keys, next, input.id],
            )
          : await c.query(
              "INSERT INTO ticket_fields(workspace_id,type_id,definition) VALUES($1,$2,$3) RETURNING id",
              [...keys, next],
            );
        if (next.kind === "choice")
          checkTree(
            (await forms(c, w)).fields.filter(
              (f) => f.type_id === input.type_id,
            ),
          );
        return publishForm(ctx, published.id);
      } catch (error) {
        if ((error as { code?: string }).code === "23505")
          throw new Problem(409, "Field label already used on this form.");
        throw error;
      }
    });
  });
}
