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
) {
  if (!type || state === "open") return;
  const w = user.workspace_id;
  await c.query("SELECT id FROM workspaces WHERE id=$1 FOR SHARE", [w]);
  const { rows } = await c.query<{
    id: string;
    definition: Field;
    value: unknown;
  }>(
    `SELECT f.id,f.definition,a.value
 FROM ticket_fields f JOIN ticket_types k ON (k.workspace_id,k.id)=(f.workspace_id,f.type_id)
 LEFT JOIN ticket_answers a ON (a.workspace_id,a.ticket_id,a.field_id)=(f.workspace_id,$3,f.id)
 WHERE f.workspace_id=$1 AND f.type_id=$2 AND k.active AND f.definition->>'active'='true'
 AND f.definition->>'visibility'<>'hidden' AND (f.definition->'requiredFor') ? $4
 ORDER BY (f.definition->>'position')::int,lower(f.definition->>'label')`,
    [w, type, ticket, state],
  );
  const missing = rows.filter((r) => !validValue(r.definition, r.value));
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
