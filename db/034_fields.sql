CREATE TABLE ticket_fields (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 type_id uuid NOT NULL,
 definition jsonb NOT NULL CHECK(jsonb_typeof(definition)='object'),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,type_id) REFERENCES ticket_types(workspace_id,id)
);
CREATE UNIQUE INDEX field_labels ON ticket_fields(workspace_id,type_id,lower(definition->>'label'));
CREATE TABLE ticket_answers (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 field_id uuid NOT NULL,
 value jsonb NOT NULL CHECK(jsonb_typeof(value) IN ('string','number','boolean')),
 form_version integer NOT NULL,
 PRIMARY KEY(workspace_id,ticket_id,field_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,field_id) REFERENCES ticket_fields(workspace_id,id),
 FOREIGN KEY(workspace_id,form_version) REFERENCES form_revisions(workspace_id,version)
);
CREATE INDEX field_answers ON ticket_answers(workspace_id,field_id);
