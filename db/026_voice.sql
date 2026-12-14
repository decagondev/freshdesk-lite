ALTER TABLE workspaces ADD COLUMN voice_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE voice_calls (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 provider_call text NOT NULL,
 state text NOT NULL CHECK (state IN ('ringing','missed','completed')),
 occurred_at timestamptz NOT NULL,
 entry_id uuid,
 confirmed_by uuid,
 PRIMARY KEY(workspace_id,provider_call),
 UNIQUE(workspace_id,entry_id),
 FOREIGN KEY(workspace_id,entry_id) REFERENCES call_entries(workspace_id,id),
 FOREIGN KEY(workspace_id,confirmed_by) REFERENCES members(workspace_id,id),
 CHECK ((entry_id IS NULL)=(confirmed_by IS NULL))
);
CREATE INDEX voice_review ON voice_calls(workspace_id,occurred_at) WHERE state='missed' AND entry_id IS NULL;
