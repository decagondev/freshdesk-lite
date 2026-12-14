CREATE TABLE answer_changes (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 version integer NOT NULL,
 field_id uuid NOT NULL,
 form_version integer NOT NULL,
 actor_id uuid NOT NULL,
 previous_value jsonb,
 next_value jsonb,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,ticket_id,version,field_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,field_id) REFERENCES ticket_fields(workspace_id,id),
 FOREIGN KEY(workspace_id,form_version) REFERENCES form_revisions(workspace_id,version),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
