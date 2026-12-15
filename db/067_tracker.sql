CREATE TABLE tracker_reviews (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL,
 version int NOT NULL,
 actor_id uuid NOT NULL,
 summary text NOT NULL CHECK(length(summary) BETWEEN 1 AND 255),
 requested_key text,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
CREATE TABLE tracker_links (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 review_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('queued','sending','uncertain','checking','denied','absent','linked')),
 issue_key text,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,ticket_id),
 UNIQUE(workspace_id,review_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,review_id) REFERENCES tracker_reviews(workspace_id,id),
 CHECK((issue_key IS NOT NULL)=(state='linked'))
);
CREATE TABLE simulated_tracker (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 issue_key text NOT NULL,
 operation uuid,
 summary text NOT NULL,
 PRIMARY KEY(workspace_id,issue_key),
 UNIQUE(workspace_id,operation)
);
CREATE SEQUENCE simulated_tracker_number START 2;
