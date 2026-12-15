CREATE TABLE case_merges (
 workspace_id uuid NOT NULL,
 duplicate_id uuid NOT NULL,
 survivor_id uuid NOT NULL,
 duplicate_version int NOT NULL,
 survivor_version int NOT NULL,
 actor_id uuid NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 240),
 fingerprint text NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,duplicate_id),
 FOREIGN KEY(workspace_id,duplicate_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,survivor_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id),
 CHECK(duplicate_id<>survivor_id)
);
CREATE INDEX merge_survivor ON case_merges(workspace_id,survivor_id);
