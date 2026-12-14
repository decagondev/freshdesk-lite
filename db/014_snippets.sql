CREATE TABLE snippets (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 owner_id uuid,
 name text NOT NULL,
 folder text NOT NULL,
 body text NOT NULL,
 version int NOT NULL DEFAULT 1,
 archived boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,owner_id) REFERENCES members(workspace_id,id)
);
CREATE INDEX snippet_library ON snippets(workspace_id,owner_id,folder,name) WHERE NOT archived;
