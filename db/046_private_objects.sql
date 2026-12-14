-- Only immutable identity and lifecycle metadata live in the desk database.
CREATE TABLE private_objects (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 mime text NOT NULL CHECK(length(mime) BETWEEN 1 AND 120),
 bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 1048576),
 digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '1 hour',
 completed_at timestamptz,
 message_id uuid,
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,owner_id) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id),
 CHECK(message_id IS NULL OR completed_at IS NOT NULL)
);
CREATE INDEX object_expiry ON private_objects(workspace_id,expires_at,id) WHERE message_id IS NULL;
CREATE INDEX object_message ON private_objects(workspace_id,message_id) WHERE message_id IS NOT NULL;
