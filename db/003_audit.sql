CREATE TABLE audit_events (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id),
  actor_id uuid,
  actor_kind text NOT NULL CHECK (actor_kind IN ('member','system')),
  target_id uuid NOT NULL,
  event text NOT NULL CHECK (event ~ '^[a-z]+[.][a-z_]+$'),
  correlation_id uuid NOT NULL,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id),
  CHECK ((actor_kind='system')=(actor_id IS NULL))
);
CREATE INDEX audit_timeline ON audit_events (workspace_id,seq DESC);
