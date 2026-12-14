import { z } from "zod";
import type { Command } from "./commands.ts";
import { validValue } from "./fields.ts";
import { dependentEdits } from "./dependencies.ts";
import { forms } from "./forms.ts";
import { Problem } from "./http.ts";

export const answers = z.record(
  z.uuid(),
  z.union([z.boolean(), z.number(), z.string().max(2000), z.null()]),
);
export type Answers = z.infer<typeof answers>;
type Target = { id: string; version: number; type_id: string | null };
export async function writeAnswers(
  { c, user }: Command,
  ticket: Target,
  expected: number | undefined,
  values: Answers,
) {
  const w = user.workspace_id;
  // Publish and answer writes must see the same schema for the entire transaction.
  await c.query("SELECT id FROM workspaces WHERE id=$1 FOR SHARE", [w]);
  const config = await forms(c, w);
  if (expected !== config.version)
    throw new Problem(
      409,
      "Form changed. Refresh to review the current fields.",
    );
  if (
    ticket.type_id &&
    !config.types.some((t) => t.active && t.id === ticket.type_id)
  )
    throw new Problem(422, "Select an active request type.");
  const fields = new Map(
    config.fields
      .filter(
        (f) =>
          f.active &&
          f.type_id === ticket.type_id &&
          f.visibility !== "hidden" &&
          (user.role !== "requester" || f.visibility === "public"),
      )
      .map((f) => [f.id, f]),
  );
  const existing = await c.query(
    "SELECT field_id,value FROM ticket_answers WHERE workspace_id=$1 AND ticket_id=$2",
    [w, ticket.id],
  );
  const prior: Answers = Object.fromEntries(
    existing.rows.map((r) => [r.field_id, r.value]),
  );
  const edits = dependentEdits([...fields.values()], prior, values);
  for (const [id, value] of Object.entries(edits)) {
    const field = fields.get(id);
    if (!field) throw new Problem(422, "Unknown or unavailable field.");
    if (value !== null && !validValue(field, value))
      throw new Problem(422, "Check the value for " + field.label + ".");
    const keys = [w, ticket.id, id];
    if ((prior[id] ?? null) === value) continue;
    if (value === null)
      await c.query(
        "DELETE FROM ticket_answers WHERE workspace_id=$1 AND ticket_id=$2 AND field_id=$3",
        keys,
      );
    else
      await c.query(
        `INSERT INTO ticket_answers(workspace_id,ticket_id,field_id,value,form_version) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(workspace_id,ticket_id,field_id) DO UPDATE SET value=EXCLUDED.value,form_version=EXCLUDED.form_version`,
        [...keys, JSON.stringify(value), expected],
      );
    await c.query(
      `INSERT INTO answer_changes(workspace_id,ticket_id,field_id,version,form_version,actor_id,previous_value,next_value)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        ...keys,
        ticket.version,
        expected,
        user.id,
        JSON.stringify(prior[id]),
        value === null ? null : JSON.stringify(value),
      ],
    );
  }
  return Object.keys(edits);
}

// Only used inside the staff timeline query. Hidden field values never enter the response.
export const staffForm = `(SELECT form_version FROM workspaces WHERE id=t.workspace_id) AS current_form_version,
 (SELECT json_agg(json_build_object('id',k.id,'name',k.name) ORDER BY k.position,lower(k.name)) FROM ticket_types k
 WHERE k.workspace_id=t.workspace_id AND k.active) AS types,
 (SELECT json_agg(f.definition||jsonb_build_object('id',f.id,'value',a.value) ORDER BY (f.definition->>'position')::int,lower(f.definition->>'label'))
 FROM ticket_fields f LEFT JOIN ticket_answers a ON (a.workspace_id,a.field_id,a.ticket_id)=(f.workspace_id,f.id,t.id)
 WHERE f.workspace_id=t.workspace_id AND f.type_id=t.type_id AND f.definition->>'visibility'<>'hidden'
 AND (f.definition->>'active'='true' OR a.field_id IS NOT NULL)) AS fields,
 (SELECT json_agg(json_build_object('version',ch.version,'label',d->>'label','before',ch.previous_value,'after',ch.next_value,'by',m.name)
 ORDER BY ch.version DESC,ch.field_id)
 FROM answer_changes ch JOIN form_revisions r ON (ch.workspace_id,ch.form_version)=(r.workspace_id,r.version)
 JOIN members m ON (m.workspace_id,m.id)=(ch.workspace_id,ch.actor_id)
 JOIN ticket_fields f ON (f.workspace_id,f.id)=(ch.workspace_id,ch.field_id)
 CROSS JOIN LATERAL jsonb_array_elements(r.definition->'fields') d
 WHERE ch.workspace_id=t.workspace_id AND ch.ticket_id=t.id AND d->>'id'=ch.field_id::text AND f.definition->>'visibility'<>'hidden') AS answer_history`;
