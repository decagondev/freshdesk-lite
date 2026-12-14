-- Private service notes have a durable author without creating a sign-in identity.
ALTER TABLE members ADD COLUMN service_id uuid,
 ADD FOREIGN KEY(workspace_id,service_id) REFERENCES integration_clients(workspace_id,id),
 ADD UNIQUE(workspace_id,service_id),
 ADD CHECK(service_id IS NULL OR (NOT active AND role='agent' AND staff_scope='restricted' AND channel IS NULL));

CREATE TABLE service_commands (
 workspace_id uuid NOT NULL,
 client_id uuid NOT NULL,
 client_version integer NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL,
 ticket_version integer NOT NULL,
 request_key text NOT NULL,
 fingerprint text NOT NULL,
 receipt jsonb NOT NULL,
 proposal text,
 audience jsonb,
 state text NOT NULL CHECK(state IN ('noted','pending','approved','declined')),
 message_id uuid,
 reviewer_id uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reviewed_at timestamptz,
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,client_id,request_key),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,client_id) REFERENCES integration_clients(workspace_id,id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id),
 FOREIGN KEY(workspace_id,reviewer_id) REFERENCES members(workspace_id,id),
 CHECK((state='pending')=(proposal IS NOT NULL)),
 CHECK((state='noted')=(audience IS NULL)),
 CHECK((state IN ('approved','noted'))=(message_id IS NOT NULL)),
 CHECK((state IN ('approved','declined'))=(reviewer_id IS NOT NULL))
);
CREATE INDEX pending_replies ON service_commands(workspace_id,ticket_id,ticket_version,created_at) WHERE state='pending';
