import type { Pool, PoolClient } from "pg";
import { forms } from "./forms.ts";
import { Problem } from "./http.ts";

export async function publicForm(db: Pool, w: string) {
  const { types, fields, default_type_id, version } = await forms(db, w);
  const active = types.filter((t) => t.active);
  return {
    version,
    default_type_id,
    types: active.map(({ id, name, layout, instructions }) => ({
      id,
      name,
      layout,
      instructions,
      fields: fields
        .filter(
          (f) => f.type_id === id && f.active && f.visibility === "public",
        )
        .map((f) => ({
          id: f.id,
          label: f.label,
          kind: f.kind,
          ...(f.kind === "choice"
            ? {
                parent_id: f.parent_id,
                options: f.options.filter((o) => !o.retired),
              }
            : f.kind === "number"
              ? { min: f.min, max: f.max }
              : f.kind === "text"
                ? { maxLength: f.maxLength }
                : {}),
        })),
    })),
  };
}
export async function checkType(
  c: PoolClient,
  w: string,
  type: string,
  version?: number,
) {
  const {
    rows: [row],
  } = await c.query(
    "SELECT form_version FROM workspaces WHERE id=$1 FOR UPDATE",
    [w],
  );
  if (row.form_version !== version)
    throw new Problem(409, "The form changed. Review the latest questions.");
  const result = await c.query(
    "SELECT 1 FROM ticket_types WHERE workspace_id=$1 AND id=$2 AND active",
    [w, type],
  );
  if (!result.rowCount)
    throw new Problem(422, "Select an available request type.");
}
export const publicAnswers = `(SELECT json_build_object('name',k.name,'answers',
 (SELECT json_agg(json_build_object('label',f.definition->>'label','value',
 CASE WHEN f.definition->>'kind'='choice' THEN
 (SELECT opt->'label' FROM jsonb_array_elements(f.definition->'options') opt WHERE opt->'key'=a.value)
 ELSE a.value END) ORDER BY (f.definition->>'position')::int,lower(f.definition->>'label'))
 FROM ticket_answers a JOIN ticket_fields f ON (a.workspace_id,a.field_id)=(f.workspace_id,f.id)
 WHERE a.workspace_id=t.workspace_id AND a.ticket_id=t.id AND f.type_id=k.id
 AND f.definition->>'active'='true' AND f.definition->>'visibility'='public'))
 FROM ticket_types k WHERE k.workspace_id=t.workspace_id AND k.id=t.type_id AND k.active) AS form`;
