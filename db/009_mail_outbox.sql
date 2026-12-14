CREATE TABLE mail_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 message_id uuid NOT NULL,
 mailbox text NOT NULL,
 payload jsonb NOT NULL,
 state text NOT NULL DEFAULT 'queued',
 provider_id text UNIQUE,
 internet_id text,
 attempts integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 next_attempt timestamptz DEFAULT now(),
 first_attempt timestamptz,
 UNIQUE(workspace_id,message_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id)
);
CREATE INDEX mail_pending ON mail_outbox(next_attempt,id) WHERE next_attempt IS NOT NULL;
CREATE TABLE simulated_deliveries (
 send_key text PRIMARY KEY,
 payload jsonb NOT NULL,
 receipt jsonb NOT NULL,
 raw text NOT NULL
);
