CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL
);
CREATE TABLE members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email=lower(email)),
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('requester','agent','admin')),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (workspace_id,id),
  UNIQUE (workspace_id,email)
);
