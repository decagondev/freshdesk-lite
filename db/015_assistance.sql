ALTER TABLE workspaces ADD COLUMN draft_daily_limit integer NOT NULL DEFAULT 0 CHECK (draft_daily_limit BETWEEN 0 AND 1000);
CREATE TABLE draft_spend (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 day date NOT NULL,
 requests integer NOT NULL CHECK(requests>0),
 PRIMARY KEY(workspace_id,day)
);
