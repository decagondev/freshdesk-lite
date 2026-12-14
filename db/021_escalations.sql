CREATE TABLE issue_previews (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 agent_id uuid NOT NULL,
 version integer NOT NULL,
 summary text NOT NULL CHECK(length(summary) BETWEEN 1 AND 800),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,agent_id) REFERENCES members(workspace_id,id)
);
CREATE TABLE escalations (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 preview_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('queued','sending','uncertain','denied','linked','absent')),
 issue_url text,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,ticket_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,preview_id) REFERENCES issue_previews(workspace_id,id),
 CHECK ((state='linked')=(issue_url IS NOT NULL))
);
CREATE TABLE simulated_issues (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 number integer GENERATED ALWAYS AS IDENTITY,
 summary text NOT NULL,
 PRIMARY KEY(workspace_id,ticket_id),
 UNIQUE(workspace_id,number)
);
