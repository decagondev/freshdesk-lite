ALTER TABLE workspaces ADD COLUMN customer_updates boolean NOT NULL DEFAULT false;
CREATE TABLE notification_events (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL,
 version integer NOT NULL,
 kind text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,ticket_id,version,kind),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id)
);
CREATE TABLE notification_outbox (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 event_id uuid NOT NULL,
 member_id uuid NOT NULL,
 recipient text NOT NULL,
 audience text NOT NULL CHECK(audience IN ('customer','staff')),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','suppressed','accepted')),
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,event_id,member_id),
 FOREIGN KEY(workspace_id,event_id) REFERENCES notification_events(workspace_id,id),
 FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id)
);
CREATE INDEX pending_notifications ON notification_outbox(workspace_id,event_id) WHERE state='queued';
