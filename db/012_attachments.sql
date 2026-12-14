ALTER TABLE workspaces ADD COLUMN screenshot_mode text NOT NULL DEFAULT 'off' CHECK (screenshot_mode IN ('off','simulated','outage'));
ALTER TABLE messages ADD COLUMN attachment_status text CHECK(attachment_status IN ('available','unsupported','oversized','unavailable','rejected'));
CREATE TABLE screenshots (
 workspace_id uuid NOT NULL,
 message_id uuid NOT NULL,
 bytes bytea NOT NULL CHECK(octet_length(bytes) BETWEEN 1 AND 524288),
 PRIMARY KEY(workspace_id,message_id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id)
);
CREATE TABLE screenshot_grants (
 grant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL,
 message_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '60 seconds',
 FOREIGN KEY(workspace_id,message_id) REFERENCES screenshots(workspace_id,message_id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
