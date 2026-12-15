CREATE TABLE survey_settings (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces(id),
 revision int NOT NULL CHECK(revision>0),
 enabled boolean NOT NULL,
 days int NOT NULL CHECK(days BETWEEN 1 AND 30)
);
CREATE TABLE surveys (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL,
 version integer NOT NULL,
 requester_id uuid NOT NULL,
 invited_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 expires_at timestamptz NOT NULL,
 invalidated_at timestamptz,
 answered_at timestamptz,
 score smallint CHECK(score BETWEEN 1 AND 5),
 comment text CHECK(length(comment) BETWEEN 1 AND 1000),
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,ticket_id,version),
 FOREIGN KEY(workspace_id,ticket_id,version) REFERENCES ticket_changes(workspace_id,ticket_id,version),
 FOREIGN KEY(workspace_id,requester_id) REFERENCES members(workspace_id,id),
 CHECK(expires_at>invited_at),
 CHECK((answered_at IS NULL)=(score IS NULL)),
 CHECK(answered_at IS NOT NULL OR comment IS NULL)
);
CREATE UNIQUE INDEX current_survey ON surveys(workspace_id,ticket_id) WHERE invalidated_at IS NULL;
CREATE INDEX survey_responses ON surveys(workspace_id,answered_at) WHERE answered_at IS NOT NULL;
