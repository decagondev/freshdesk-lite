-- Channel identities are ticket authors only. They have no login, even for an existing portal address.
ALTER TABLE members ADD COLUMN channel text;
ALTER TABLE members ADD COLUMN channel_address text;
ALTER TABLE members ADD CONSTRAINT channel_actor CHECK (
 (channel IS NULL AND channel_address IS NULL) OR
 (channel IS NOT NULL AND channel_address IS NOT NULL AND role='requester' AND NOT active));
CREATE UNIQUE INDEX channel_identity ON members(workspace_id,channel,channel_address);
CREATE TABLE mail_links (
 workspace_id uuid NOT NULL,
 mailbox text NOT NULL,
 internet_id text NOT NULL,
 ticket_id uuid NOT NULL,
 message_id uuid NOT NULL,
 fingerprint text,
 linked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,mailbox,internet_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id)
);
CREATE INDEX mail_chain ON mail_links(workspace_id,ticket_id,linked_at);
ALTER TABLE inbound_mail ADD COLUMN ticket_id uuid;
ALTER TABLE inbound_mail ADD FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id);
