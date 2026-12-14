import { addressParser, type Email } from "postal-mime";
import { z } from "zod";
import type { PoolClient } from "pg";
export type Participant = { kind: "to" | "cc"; address: string };
const valid = z.email().max(254);
// Headers describe visibility on one incoming message. Only provider evidence identifies an author.
export function participants(
  mail: Email,
  author: string | null,
  envelope: string,
): Participant[] | null {
  const seen = new Set([author, envelope.toLowerCase()]);
  const result: Participant[] = [];
  for (const kind of ["to", "cc"] as const) {
    for (const header of mail.headers.filter((h) => h.key === kind)) {
      if (header.value.length > 8192) return null;
      for (const parsed of addressParser(header.value, { flatten: true })) {
        const address = parsed.address?.trim().toLowerCase();
        if (!address || !valid.safeParse(address).success || seen.has(address))
          continue;
        seen.add(address);
        result.push({ kind, address });
        if (result.length > 20) return null;
      }
    }
  }
  return result;
}
export async function externalParticipants(
  c: PoolClient,
  w: string,
  people: Participant[],
) {
  if (!people.length) return [];
  const { rows } = await c.query(
    "SELECT recipient FROM mailbox_routes WHERE workspace_id=$1 AND recipient=ANY($2::text[])",
    [w, people.map((p) => p.address)],
  );
  const own = new Set(rows.map((r) => r.recipient));
  return people.filter((p) => !own.has(p.address));
}
export async function recordParticipants(
  c: PoolClient,
  w: string,
  message: string,
  people: Participant[],
) {
  if (!people.length) return;
  await c.query(
    `INSERT INTO mail_participants(workspace_id,message_id,kind,address,position)
 SELECT $1,$2,person->>'kind',person->>'address',n FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY p(person,n)`,
    [w, message, JSON.stringify(people)],
  );
}
export const staffParticipants = `(SELECT json_agg(json_build_object('kind',p.kind,'address',p.address) ORDER BY p.position) FROM mail_participants p WHERE p.workspace_id=m.workspace_id AND p.message_id=m.id)`;
