CREATE TABLE service_calendars (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 revision int NOT NULL CHECK(revision>0),
 enabled boolean NOT NULL,
 definition jsonb NOT NULL,
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,revision),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
