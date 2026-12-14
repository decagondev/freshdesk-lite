CREATE TABLE service_policies (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 revision int NOT NULL CHECK(revision>0),
 enabled boolean NOT NULL,
 defaults jsonb NOT NULL,
 overrides jsonb NOT NULL,
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,revision),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
-- Immutable event inputs. Changing a ticket does not rewrite its earlier target decisions.
CREATE TABLE service_selections (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 version int NOT NULL,
 policy_revision int NOT NULL,
 calendar_revision int NOT NULL,
 priority text NOT NULL,
 company_id uuid,
 reason text NOT NULL,
 targets jsonb NOT NULL,
 PRIMARY KEY(workspace_id,ticket_id,version),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,policy_revision) REFERENCES service_policies(workspace_id,revision),
 FOREIGN KEY(workspace_id,calendar_revision) REFERENCES service_calendars(workspace_id,revision)
);
