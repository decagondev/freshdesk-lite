CREATE TABLE connector_destinations (
 workspace_id uuid REFERENCES workspaces(id),
 destination text NOT NULL,
 state text NOT NULL CHECK (state IN ('active','paused','removed')),
 PRIMARY KEY(workspace_id,destination)
);
CREATE TABLE connector_jobs (
 workspace_id uuid NOT NULL,
 destination text NOT NULL,
 event_id uuid NOT NULL DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL,
 reference integer NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','leased','review','delivered','cancelled')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 replays integer NOT NULL DEFAULT 0,
 outcome text,
 lease uuid,
 due timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,event_id),
 FOREIGN KEY(workspace_id,destination) REFERENCES connector_destinations(workspace_id,destination),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 UNIQUE(workspace_id,destination,ticket_id)
);
CREATE INDEX connector_due ON connector_jobs(due,event_id) WHERE state IN ('queued','leased');
CREATE INDEX connector_history ON connector_jobs(workspace_id,state,occurred_at DESC);
CREATE TABLE simulated_receipts (
 workspace_id uuid NOT NULL,
 event_id uuid NOT NULL,
 destination text NOT NULL,
 payload jsonb NOT NULL,
 PRIMARY KEY(workspace_id,event_id)
);
