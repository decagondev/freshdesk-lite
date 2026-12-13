-- This staging fixture stands in for a provider's durable message store.
CREATE TABLE simulated_provider_mail (
 provider_id text PRIMARY KEY,
 payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mail_events (
 account text NOT NULL,
 event_id text NOT NULL,
 provider_id text NOT NULL,
 workspace_id uuid REFERENCES workspaces(id),
 received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account,event_id)
);
CREATE TABLE inbound_mail (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 account text NOT NULL,
 provider_id text NOT NULL,
 mailbox text NOT NULL,
 state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','ready','held','processed','ignored')),
 attempts integer NOT NULL DEFAULT 0,
 reason text,
 received_at timestamptz NOT NULL DEFAULT now(),
 next_attempt timestamptz NOT NULL DEFAULT now(),
 content jsonb,
 UNIQUE(account,provider_id)
);
CREATE INDEX inbound_queue ON inbound_mail(next_attempt,id) WHERE state='queued';
