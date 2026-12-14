ALTER TABLE workspaces ADD COLUMN actions_paused boolean NOT NULL DEFAULT false;
CREATE TABLE delayed_actions (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL,
 expected_version integer NOT NULL CHECK(expected_version>0),
 operation_key text NOT NULL CHECK(length(operation_key) BETWEEN 1 AND 180),
 kind text NOT NULL,
 revision integer NOT NULL CHECK(revision>=0),
 due_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','leased','done','cancelled','failed')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 lease_id uuid,
 lease_until timestamptz,
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,operation_key),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 CHECK((state='leased')=(lease_id IS NOT NULL) AND (state='leased')=(lease_until IS NOT NULL))
);
CREATE INDEX actions_due ON delayed_actions(workspace_id,due_at,id) WHERE state IN ('waiting','leased');
CREATE TABLE action_effects (
 workspace_id uuid NOT NULL,
 operation_key text NOT NULL,
 accepted_at timestamptz NOT NULL,
 PRIMARY KEY(workspace_id,operation_key),
 FOREIGN KEY(workspace_id,operation_key) REFERENCES delayed_actions(workspace_id,operation_key)
);
