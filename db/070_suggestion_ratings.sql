ALTER TABLE workspaces ADD COLUMN suggestion_ratings text NOT NULL DEFAULT 'off'
 CHECK(suggestion_ratings IN ('off','local','simulated'));

CREATE TABLE suggestion_ratings (
 workspace_id uuid NOT NULL,
 suggestion uuid NOT NULL,
 version integer NOT NULL CHECK(version>0),
 rating text NOT NULL CHECK(rating IN ('helpful','unhelpful')),
 reason text NOT NULL CHECK(reason IN ('accurate','clear','incomplete','incorrect','irrelevant','tone')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,suggestion,version),
 FOREIGN KEY(workspace_id,suggestion) REFERENCES suggestion_reviews(workspace_id,id)
);
-- This projection is the complete simulated connector payload.
CREATE TABLE simulated_ratings (
 workspace_id uuid NOT NULL,
 suggestion uuid NOT NULL,
 version integer NOT NULL,
 PRIMARY KEY(workspace_id,suggestion,version),
 FOREIGN KEY(workspace_id,suggestion,version) REFERENCES suggestion_ratings(workspace_id,suggestion,version)
);
CREATE VIEW simulated_rating_events AS
 SELECT s.workspace_id,jsonb_build_object('suggestion',s.suggestion,'version',s.version,'rating',r.rating,'reason',r.reason) AS payload
 FROM simulated_ratings s JOIN suggestion_ratings r USING(workspace_id,suggestion,version);
