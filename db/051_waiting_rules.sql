CREATE TABLE waiting_rules (
 workspace_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('remind','close')),
 revision integer NOT NULL CHECK(revision>0),
 enabled boolean NOT NULL,
 hours integer NOT NULL CHECK(hours BETWEEN 1 AND 2160),
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,kind,revision),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
CREATE INDEX reminder_version ON delayed_actions(workspace_id,ticket_id,expected_version) WHERE kind='remind';
