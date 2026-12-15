ALTER TABLE workspaces ADD COLUMN internal_guidance boolean NOT NULL DEFAULT false;

-- A separate series. Approval points to an immutable text AND team pair.
CREATE TABLE internal_guides (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 version int NOT NULL DEFAULT 0,
 PRIMARY KEY(workspace_id,id)
);
CREATE TABLE internal_revisions (
 workspace_id uuid NOT NULL,
 guide_id uuid NOT NULL,
 version int NOT NULL CHECK(version>0),
 team uuid NOT NULL,
 title text NOT NULL,
 body text NOT NULL,
 approved int,
 editor uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('save','approve','withdraw')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,guide_id,version),
 FOREIGN KEY(workspace_id,guide_id) REFERENCES internal_guides(workspace_id,id),
 FOREIGN KEY(workspace_id,guide_id,approved) REFERENCES internal_revisions(workspace_id,guide_id,version),
 FOREIGN KEY(workspace_id,team) REFERENCES support_groups(workspace_id,id),
 FOREIGN KEY(workspace_id,editor) REFERENCES members(workspace_id,id)
);

CREATE VIEW team_guidance AS
 SELECT a.workspace_id,a.id,r.version AS revision,r.team,g.name,r.title,r.body
 FROM internal_guides a JOIN workspaces w ON w.id=a.workspace_id AND w.internal_guidance
 JOIN internal_revisions latest ON (latest.workspace_id,latest.guide_id,latest.version)=(a.workspace_id,a.id,a.version)
 JOIN internal_revisions r ON (r.workspace_id,r.guide_id,r.version)=(a.workspace_id,a.id,latest.approved)
 JOIN support_groups g ON (g.workspace_id,g.id)=(r.workspace_id,r.team) AND g.active;

CREATE FUNCTION guides_for(w uuid,who uuid) RETURNS SETOF team_guidance
LANGUAGE sql STABLE AS $$
 SELECT a.* FROM team_guidance a JOIN members m ON m.workspace_id=a.workspace_id AND m.id=who AND m.active
 WHERE a.workspace_id=w AND (m.role='admin' OR (m.role='agent' AND EXISTS (
 SELECT 1 FROM group_members gm WHERE gm.workspace_id=w AND gm.group_id=a.team AND gm.member_id=who)))
$$;
