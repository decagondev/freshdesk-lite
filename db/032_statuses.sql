CREATE TABLE desk_statuses (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 state text NOT NULL CHECK(state IN ('open','pending','resolved','closed')),
 label text NOT NULL CHECK(length(btrim(label)) BETWEEN 1 AND 80),
 active boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,id,state)
);
CREATE UNIQUE INDEX status_label ON desk_statuses(workspace_id,lower(label));
CREATE TABLE status_revisions (
 workspace_id uuid NOT NULL,
 status_id uuid NOT NULL,
 version integer NOT NULL,
 label text NOT NULL,
 active boolean NOT NULL,
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,status_id,version),
 FOREIGN KEY(workspace_id,status_id) REFERENCES desk_statuses(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
ALTER TABLE tickets ADD COLUMN status_id uuid,
 ADD COLUMN status_version integer, ADD COLUMN status_label text,
 ADD CHECK(num_nonnulls(status_id,status_version,status_label) IN (0,3)),
 ADD FOREIGN KEY(workspace_id,status_id,status) REFERENCES desk_statuses(workspace_id,id,state),
 ADD FOREIGN KEY(workspace_id,status_id,status_version) REFERENCES status_revisions(workspace_id,status_id,version);
