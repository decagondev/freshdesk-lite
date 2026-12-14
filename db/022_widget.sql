CREATE TABLE widget_codes (
 workspace_id uuid NOT NULL,
 requester_id uuid NOT NULL,
 digest text PRIMARY KEY,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 fingerprint text,
 ticket_id uuid,
 FOREIGN KEY(workspace_id,requester_id) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id)
);
