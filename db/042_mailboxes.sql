CREATE TABLE mailboxes (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 address text NOT NULL CHECK(address=lower(address)),
 sender text NOT NULL,
 group_id uuid,
 active boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,address),
 FOREIGN KEY(workspace_id,group_id) REFERENCES support_groups(workspace_id,id)
);
-- The local simulator has one delivery namespace. An alias never changes owner.
CREATE TABLE mailbox_routes (
 recipient text PRIMARY KEY CHECK(recipient=lower(recipient)),
 workspace_id uuid NOT NULL,
 mailbox text NOT NULL,
 FOREIGN KEY(workspace_id,mailbox) REFERENCES mailboxes(workspace_id,address)
);
INSERT INTO mailboxes(workspace_id,address,sender)
 SELECT id,'help@pilot.north.example','help@pilot.north.example' FROM workspaces WHERE slug='north';
INSERT INTO mailbox_routes SELECT address,workspace_id,address FROM mailboxes;
ALTER TABLE inbound_mail ADD COLUMN envelope_recipient text;
UPDATE inbound_mail SET envelope_recipient=mailbox;
ALTER TABLE tickets ADD COLUMN mailbox text;
UPDATE tickets t SET mailbox=b.address FROM members m JOIN mailboxes b
 ON b.workspace_id=m.workspace_id AND 'email:'||b.address=m.channel
 WHERE t.workspace_id=m.workspace_id AND t.requester_id=m.id AND t.source='email';
ALTER TABLE tickets ADD FOREIGN KEY(workspace_id,mailbox) REFERENCES mailboxes(workspace_id,address);
