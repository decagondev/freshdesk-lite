ALTER TABLE workspaces ADD COLUMN messaging_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE messaging_contacts (
 workspace_id uuid NOT NULL,
 member_id uuid NOT NULL,
 opted_in boolean NOT NULL DEFAULT false,
 last_inbound timestamptz,
 PRIMARY KEY(workspace_id,member_id),
 FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id)
);
CREATE TABLE messaging_threads (
 workspace_id uuid NOT NULL,
 conversation text NOT NULL,
 member_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,conversation),
 FOREIGN KEY(workspace_id,member_id) REFERENCES messaging_contacts(workspace_id,member_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id)
);
CREATE TABLE messaging_events (
 workspace_id uuid NOT NULL,
 provider_id text NOT NULL,
 fingerprint text NOT NULL,
 member_id uuid NOT NULL,
 ticket_id uuid,
 PRIMARY KEY(workspace_id,provider_id),
 FOREIGN KEY(workspace_id,member_id) REFERENCES messaging_contacts(workspace_id,member_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id)
);
CREATE TABLE messaging_outbox (
 workspace_id uuid NOT NULL,
 message_id uuid NOT NULL,
 member_id uuid NOT NULL,
 conversation text NOT NULL,
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','blocked','sent')),
 reason text,
 queued_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,message_id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id),
 FOREIGN KEY(workspace_id,member_id) REFERENCES messaging_contacts(workspace_id,member_id)
);
CREATE TABLE simulated_messages (
 workspace_id uuid NOT NULL,
 message_id uuid NOT NULL,
 conversation text NOT NULL,
 recipient text NOT NULL,
 body text NOT NULL,
 PRIMARY KEY(workspace_id,message_id)
);
