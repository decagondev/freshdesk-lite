CREATE TABLE login_challenges (
  workspace_id uuid NOT NULL,
  member_id uuid NOT NULL,
  digest text PRIMARY KEY,
  expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
  FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id)
);
CREATE TABLE sessions (
  workspace_id uuid NOT NULL,
  member_id uuid NOT NULL,
  digest text PRIMARY KEY,
  expires_at timestamptz NOT NULL DEFAULT now()+interval '8 hours',
  FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id)
);
CREATE INDEX sessions_by_member ON sessions (workspace_id,member_id);
CREATE INDEX challenges_by_member ON login_challenges (workspace_id,member_id);
