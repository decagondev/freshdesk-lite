CREATE TABLE workspace_tags (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 label text NOT NULL CHECK(length(label) BETWEEN 1 AND 40),
 normalized text NOT NULL,
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,normalized)
);
CREATE TABLE ticket_tags (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 tag_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,ticket_id,tag_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,tag_id) REFERENCES workspace_tags(workspace_id,id)
);
CREATE INDEX tagged_tickets ON ticket_tags(workspace_id,tag_id,ticket_id);
