CREATE TABLE routing_versions (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 version integer NOT NULL CHECK(version > 0),
 enabled boolean NOT NULL,
 rules jsonb NOT NULL CHECK(jsonb_typeof(rules)='array' AND jsonb_array_length(rules)<=20),
 author_id uuid NOT NULL,
 published_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,version),
 FOREIGN KEY(workspace_id,author_id) REFERENCES members(workspace_id,id)
);
