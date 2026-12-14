ALTER TABLE members ADD COLUMN staff_scope text NOT NULL DEFAULT 'workspace'
 CHECK(staff_scope IN ('workspace','restricted','lead')),
 ADD COLUMN allow_unassigned boolean NOT NULL DEFAULT false,
 ADD COLUMN allow_outside boolean NOT NULL DEFAULT false,
 ADD COLUMN access_version integer NOT NULL DEFAULT 1,
 ADD CHECK(role='agent' OR (staff_scope='workspace' AND NOT allow_unassigned AND NOT allow_outside));

-- The team and ownership tests are independent. An explicit exception for one
-- dimension never implies the other, and a workspace boundary has no override.
CREATE FUNCTION staff_can_read(w uuid, who uuid, team uuid, owner_id uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(
 SELECT 1 FROM members m WHERE m.workspace_id=w AND m.id=who AND m.active
 AND m.role IN ('agent','admin') AND (
 m.staff_scope='workspace' OR (
 (m.allow_outside OR EXISTS (
 SELECT 1 FROM group_members gm JOIN support_groups g
 ON (g.workspace_id,g.id)=(gm.workspace_id,gm.group_id)
 WHERE gm.workspace_id=w AND gm.group_id=team AND gm.member_id=who AND g.active
 AND (m.staff_scope='restricted' OR gm.lead)))
 AND CASE WHEN owner_id IS NULL THEN m.allow_unassigned
          ELSE owner_id=who OR m.staff_scope='lead' END)))
$$;
CREATE TABLE staff_access_changes (
 workspace_id uuid NOT NULL,
 member_id uuid NOT NULL,
 version integer NOT NULL,
 actor_id uuid NOT NULL,
 policy jsonb NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,member_id,version),
 FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
