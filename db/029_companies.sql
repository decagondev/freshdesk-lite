CREATE TABLE companies (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 120),
 version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,id)
);
CREATE UNIQUE INDEX company_name ON companies(workspace_id,lower(name));
ALTER TABLE contacts ADD COLUMN company_id uuid,
 ADD FOREIGN KEY(workspace_id,company_id) REFERENCES companies(workspace_id,id);
ALTER TABLE tickets ADD COLUMN company_id uuid,
 ADD FOREIGN KEY(workspace_id,company_id) REFERENCES companies(workspace_id,id);
CREATE INDEX company_cases ON tickets(workspace_id,company_id,number DESC) WHERE company_id IS NOT NULL;
