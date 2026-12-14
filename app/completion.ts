import type { Command } from "./commands.ts";
import type { Status } from "./lifecycle.ts";
import { validValue, type Field } from "./fields.ts";
import { Problem } from "./http.ts";

// Read after applying the proposed answers in the same transaction.
// Open is always reachable on a customer reply.
export async function checkCompletion(
  { c, user }: Command,
  ticket: string,
  type: string | null,
  state: Status,
  preview = false,
) {
  if (!type || state === "open") return;
  const w = user.workspace_id;
  if (!preview)
    await c.query("SELECT id FROM workspaces WHERE id=$1 FOR SHARE", [w]);
  const { rows } = await c.query<{
    id: string;
    definition: Field;
    value: unknown;
    parent: unknown;
  }>(
    `SELECT f.id,f.definition,a.value,p.value AS parent
 FROM ticket_fields f JOIN ticket_types k ON (k.workspace_id,k.id)=(f.workspace_id,f.type_id)
 LEFT JOIN ticket_answers a ON (a.workspace_id,a.ticket_id,a.field_id)=(f.workspace_id,$3,f.id)
 LEFT JOIN ticket_answers p ON p.workspace_id=f.workspace_id AND p.ticket_id=$3 AND p.field_id=(f.definition->>'parent_id')::uuid
 WHERE f.workspace_id=$1 AND f.type_id=$2 AND k.active AND f.definition->>'active'='true'
 AND f.definition->>'visibility'<>'hidden' AND (f.definition->'requiredFor') ? $4
 ORDER BY (f.definition->>'position')::int,lower(f.definition->>'label')`,
    [w, type, ticket, state],
  );
  const missing = rows.filter(({ definition: f, value, parent }) => {
    if (f.kind === "choice" && f.parent_id) {
      const available = f.options.filter(
        (o) => !o.retired && o.parent === parent,
      );
      return available.length > 0 && !available.some((o) => o.key === value);
    }
    return !validValue(f, value);
  });
  if (missing.length) {
    const problem = new Problem(
      422,
      "Complete the required fields before moving to " + state + ".",
    );
    problem.fieldErrors = Object.fromEntries(
      missing.map((r) => [r.id, "Required for " + state + "."]),
    );
    throw problem;
  }
}
