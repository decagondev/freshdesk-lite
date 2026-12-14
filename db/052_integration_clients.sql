CREATE TABLE integration_clients (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 label text NOT NULL CHECK(length(label) BETWEEN 1 AND 64),
 scopes text[] NOT NULL CHECK(cardinality(scopes)>0 AND scopes <@ ARRAY['read','note','reply']),
 group_id uuid,
 digest text UNIQUE CHECK(digest ~ '^[a-f0-9]{64}$'),
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 issued_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 last_used_at timestamptz,
 uses bigint NOT NULL DEFAULT 0,
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,group_id) REFERENCES support_groups(workspace_id,id),
 CHECK((revoked_at IS NULL)=(digest IS NOT NULL))
);
