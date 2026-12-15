CREATE TABLE case_links (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 first_id uuid NOT NULL,
 second_id uuid NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 240),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 removed_by uuid,
 removed_at timestamptz,
 removal_reason text CHECK(length(btrim(removal_reason)) BETWEEN 1 AND 240),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,first_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,second_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,created_by) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,removed_by) REFERENCES members(workspace_id,id),
 CHECK(first_id<second_id),
 CHECK((removed_by IS NULL)=(removed_at IS NULL) AND (removed_at IS NULL)=(removal_reason IS NULL))
);
CREATE UNIQUE INDEX linked_pair ON case_links(workspace_id,first_id,second_id) WHERE removed_at IS NULL;
CREATE INDEX linked_reverse ON case_links(workspace_id,second_id) WHERE removed_at IS NULL;
