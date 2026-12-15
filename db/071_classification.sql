ALTER TABLE workspaces ADD COLUMN classification_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE classification_reviews (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 ticket_version integer NOT NULL,
 form_version integer NOT NULL,
 field_id uuid NOT NULL,
 choice text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (workspace_id,id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,field_id) REFERENCES ticket_fields(workspace_id,id)
);
