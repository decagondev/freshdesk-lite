ALTER TABLE workspaces ADD COLUMN reporting boolean NOT NULL DEFAULT false;
CREATE INDEX ticket_intake ON tickets(workspace_id,created_at);
