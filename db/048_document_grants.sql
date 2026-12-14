CREATE TABLE document_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL,
 object_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '60 seconds',
 FOREIGN KEY(workspace_id,object_id) REFERENCES private_objects(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
CREATE INDEX document_expiry ON document_grants(workspace_id,expires_at);
