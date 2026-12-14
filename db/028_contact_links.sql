CREATE TABLE contact_link_events (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 workspace_id uuid NOT NULL,
 contact_id uuid NOT NULL,
 member_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('linked','unlinked','revoked')),
 happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(workspace_id,contact_id) REFERENCES contacts(workspace_id,id),
 FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
CREATE INDEX contact_link_history ON contact_link_events(workspace_id,contact_id,seq DESC);
