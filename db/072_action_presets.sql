ALTER TABLE workspaces ADD COLUMN presets_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE action_presets (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 group_id uuid,
 type_id uuid,
 name text NOT NULL,
 actions jsonb NOT NULL,
 creator uuid NOT NULL,
 archived boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,group_id) REFERENCES support_groups(workspace_id,id),
 FOREIGN KEY(workspace_id,type_id) REFERENCES ticket_types(workspace_id,id),
 FOREIGN KEY(workspace_id,creator) REFERENCES members(workspace_id,id)
);
