ALTER TABLE tickets ADD COLUMN follows_id uuid;
ALTER TABLE tickets ADD CONSTRAINT followup_workspace FOREIGN KEY(workspace_id,follows_id) REFERENCES tickets(workspace_id,id);
CREATE INDEX ticket_followups ON tickets(workspace_id,follows_id) WHERE follows_id IS NOT NULL;
