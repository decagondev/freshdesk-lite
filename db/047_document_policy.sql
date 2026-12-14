ALTER TABLE workspaces
 ADD COLUMN document_mode text NOT NULL DEFAULT 'off' CHECK(document_mode IN ('off','simulated','outage')),
 ADD COLUMN document_types text[] NOT NULL DEFAULT '{}' CHECK(document_types <@ ARRAY['text/plain','image/png','image/jpeg']),
 ADD COLUMN document_limit integer NOT NULL DEFAULT 1048576 CHECK(document_limit BETWEEN 1 AND 1048576),
 ADD COLUMN document_version integer NOT NULL DEFAULT 1;
ALTER TABLE private_objects
 ADD COLUMN screening text NOT NULL DEFAULT 'pending' CHECK(screening IN ('pending','clean','rejected','unsupported','mismatch','oversized','unavailable')),
 ADD COLUMN screened_version integer;
CREATE INDEX object_review ON private_objects(workspace_id,created_at DESC) WHERE screening<>'clean';
