import type { PoolClient } from "pg";
import { Problem } from "./http.ts";
type Assignment = { group_id: string | null; assignee_id: string | null };

// Transfers share this lock. Roster changes take it exclusively before locking members
// and affected tickets, so a concurrent claim cannot miss a membership removal.
export async function rosterLock(c: PoolClient, w: string, edit: boolean) {
  const fn = edit ? "pg_advisory_xact_lock" : "pg_advisory_xact_lock_shared";
  await c.query(`SELECT ${fn}(hashtextextended($1,31))`, [w]);
}
export async function assignment(
  c: PoolClient,
  w: string,
  before: Assignment,
  patch: Partial<Assignment>,
  preview = false,
) {
  const group = patch.group_id === undefined ? before.group_id : patch.group_id;
  let owner =
    patch.assignee_id === undefined ? before.assignee_id : patch.assignee_id;
  const { rows } = await c.query(
    `SELECT id,name,active FROM support_groups WHERE workspace_id=$1 AND id=ANY($2::uuid[])`,
    [w, [before.group_id, group]],
  );
  const destination = rows.find((g) => g.id === group);
  if (group && !destination?.active)
    throw new Problem(422, "Select an active group.");
  if (owner) {
    const { rowCount } = await c.query(
      `SELECT id FROM members m WHERE workspace_id=$1 AND id=$2 AND active AND role IN ('agent','admin')
 AND staff_can_read(m.workspace_id,m.id,$3,m.id)
 AND ($3::uuid IS NULL OR EXISTS(SELECT 1 FROM group_members gm WHERE gm.workspace_id=m.workspace_id AND gm.group_id=$3 AND gm.member_id=m.id)) ${preview ? "" : "FOR SHARE"}`,
      [w, owner, group],
    );
    if (!rowCount) {
      if (patch.assignee_id)
        throw new Problem(
          422,
          "Select an active staff member in the selected group.",
        );
      owner = null;
    }
  }
  return {
    group_id: group,
    assignee_id: owner,
    previous: rows.find((g) => g.id === before.group_id)?.name ?? null,
    label: destination?.name ?? null,
  };
}
