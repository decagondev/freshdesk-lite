CREATE TABLE chat_presence (
 workspace_id uuid NOT NULL,
 member_id uuid NOT NULL,
 available_until timestamptz NOT NULL,
 PRIMARY KEY(workspace_id,member_id),
 FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id)
);
CREATE TABLE chat_sessions (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 digest text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
 ended_at timestamptz,
 PRIMARY KEY(workspace_id,ticket_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id)
);
CREATE TABLE chat_acks (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 client_id uuid NOT NULL,
 message_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,ticket_id,client_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES chat_sessions(workspace_id,ticket_id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id)
);
