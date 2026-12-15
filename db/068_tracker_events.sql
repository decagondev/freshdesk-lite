ALTER TABLE tracker_links ADD COLUMN sync_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE tracker_events (
 workspace_id uuid NOT NULL,
 issue_key text NOT NULL,
 event_id uuid NOT NULL,
 origin text NOT NULL CHECK(origin IN ('desk','tracker')),
 sequence int,
 status text CHECK(status IN ('in_progress','waiting','done')),
 comment text CHECK(length(comment) BETWEEN 1 AND 800),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,event_id),
 FOREIGN KEY(workspace_id,issue_key) REFERENCES simulated_tracker(workspace_id,issue_key),
 CHECK((sequence IS NULL)=(status IS NULL)),
 CHECK(status IS NULL OR comment IS NULL)
);
CREATE UNIQUE INDEX tracker_position ON tracker_events(workspace_id,issue_key,sequence) WHERE sequence IS NOT NULL;
CREATE TABLE tracker_receipts (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 event_id uuid NOT NULL,
 message_id uuid,
 actor_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,ticket_id,event_id),
 UNIQUE(workspace_id,message_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tracker_links(workspace_id,ticket_id),
 FOREIGN KEY(workspace_id,event_id) REFERENCES tracker_events(workspace_id,event_id),
 FOREIGN KEY(workspace_id,message_id) REFERENCES messages(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
CREATE TABLE tracker_comment_reviews (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL,
 version int NOT NULL,
 actor_id uuid NOT NULL,
 selected uuid NOT NULL,
 direction text NOT NULL CHECK(direction IN ('to_tracker','to_note')),
 excerpt text NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tracker_links(workspace_id,ticket_id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
