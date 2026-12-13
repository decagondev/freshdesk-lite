CREATE TABLE ticket_changes (
  workspace_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  version integer NOT NULL,
  actor_id uuid NOT NULL,
  before_values jsonb NOT NULL,
  after_values jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(workspace_id,ticket_id,version),
  FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
  FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
