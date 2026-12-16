ALTER TABLE routing_decisions ADD COLUMN specialist jsonb;
CREATE TABLE group_capabilities (
 workspace_id uuid NOT NULL,
 group_id uuid NOT NULL,
 version integer NOT NULL CHECK(version>0),
 skills text[] NOT NULL,
 actor_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,group_id,version),
 FOREIGN KEY(workspace_id,group_id) REFERENCES support_groups(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
