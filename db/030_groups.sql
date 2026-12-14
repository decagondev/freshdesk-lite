CREATE TABLE support_groups (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 100),
 active boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,id)
);
CREATE UNIQUE INDEX support_group_name ON support_groups(workspace_id,lower(name));
CREATE TABLE group_members (
 workspace_id uuid NOT NULL,
 group_id uuid NOT NULL,
 member_id uuid NOT NULL,
 lead boolean NOT NULL,
 PRIMARY KEY(workspace_id,group_id,member_id),
 FOREIGN KEY(workspace_id,group_id) REFERENCES support_groups(workspace_id,id),
 FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id)
);
CREATE INDEX member_groups ON group_members(workspace_id,member_id,group_id);
CREATE TABLE group_revisions (
 workspace_id uuid NOT NULL,
 group_id uuid NOT NULL,
 version integer NOT NULL,
 name text NOT NULL,
 active boolean NOT NULL,
 roster jsonb NOT NULL,
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,group_id,version),
 FOREIGN KEY(workspace_id,group_id) REFERENCES support_groups(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
