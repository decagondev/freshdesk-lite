CREATE TABLE call_entries (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL,
 message_id uuid NOT NULL,
 agent_id uuid NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('answered','missed','voicemail')),
 confirmed boolean NOT NULL,
 phone text,
 callback_at timestamptz,
 completed_by uuid,
 completed_at timestamptz,
 logged_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id),
 FOREIGN KEY(workspace_id,agent_id) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,completed_by) REFERENCES members(workspace_id,id)
);
CREATE INDEX callbacks ON call_entries(workspace_id,callback_at) WHERE callback_at IS NOT NULL AND completed_at IS NULL;
