CREATE TABLE mail_feedback (
 event_id text PRIMARY KEY,
 provider_id text NOT NULL,
 recipient text NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('deferred','delivered','bounce','complaint')),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 job_id uuid REFERENCES mail_outbox(id)
);
CREATE INDEX feedback_provider ON mail_feedback(provider_id,recipient,received_at);
CREATE INDEX feedback_job ON mail_feedback(job_id,received_at);
CREATE TABLE mail_suppression (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 recipient text NOT NULL,
 reason text NOT NULL CHECK (reason IN ('bounce','complaint')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,recipient)
);
