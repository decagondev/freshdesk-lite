CREATE TABLE ticket_types (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 80),
 position integer NOT NULL CHECK(position BETWEEN 1 AND 999),
 instructions text NOT NULL,
 layout text NOT NULL CHECK(layout IN ('subject-first','message-first')),
 active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(workspace_id,id)
);
CREATE UNIQUE INDEX ticket_type_name ON ticket_types(workspace_id,lower(name));
ALTER TABLE workspaces ADD COLUMN default_type_id uuid,
 ADD COLUMN form_version integer NOT NULL DEFAULT 0,
 ADD FOREIGN KEY(id,default_type_id) REFERENCES ticket_types(workspace_id,id);
CREATE TABLE form_revisions (
 workspace_id uuid NOT NULL,
 version integer NOT NULL,
 definition jsonb NOT NULL,
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,version),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
ALTER TABLE tickets ADD COLUMN type_id uuid, ADD COLUMN form_version integer,
 ADD FOREIGN KEY(workspace_id,type_id) REFERENCES ticket_types(workspace_id,id),
 ADD FOREIGN KEY(workspace_id,form_version) REFERENCES form_revisions(workspace_id,version);
CREATE INDEX ticket_type_cases ON tickets(workspace_id,type_id,number DESC);
