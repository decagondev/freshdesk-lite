-- A disabled revision ends that measurement period. Turning clocks back on is prospective.
CREATE VIEW current_selections AS
 SELECT s.* FROM service_selections s
 WHERE s.policy_revision>coalesce((SELECT max(p.revision) FROM service_policies p WHERE p.workspace_id=s.workspace_id AND NOT p.enabled),0)
 AND s.calendar_revision>coalesce((SELECT max(c.revision) FROM service_calendars c WHERE c.workspace_id=s.workspace_id AND NOT c.enabled),0);

CREATE TABLE service_intervals (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 version int NOT NULL,
 kind text NOT NULL CHECK(kind IN ('first','next','resolution')),
 started_at timestamptz NOT NULL,
 due_at timestamptz,
 finished_at timestamptz,
 finish_version int,
 paused_at timestamptz,
 counted_ms bigint,
 history jsonb NOT NULL DEFAULT '[]',
 PRIMARY KEY(workspace_id,ticket_id,version,kind),
 FOREIGN KEY(workspace_id,ticket_id,version) REFERENCES service_selections(workspace_id,ticket_id,version),
 CHECK((finished_at IS NULL)=(finish_version IS NULL))
);
CREATE INDEX service_due ON service_intervals(workspace_id,due_at,ticket_id) WHERE finished_at IS NULL AND paused_at IS NULL;
CREATE VIEW current_intervals AS
 SELECT d.*,s.policy_revision,s.calendar_revision,s.reason,(s.targets->>d.kind)::int AS minutes
 FROM service_intervals d JOIN current_selections s USING(workspace_id,ticket_id,version);
