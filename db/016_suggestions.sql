CREATE TABLE suggestion_reviews (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 ticket_version integer NOT NULL,
 article_id uuid NOT NULL,
 revision integer NOT NULL,
 state text NOT NULL DEFAULT 'preview' CHECK(state IN ('preview','insert','discard','sent')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (workspace_id,id),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,article_id,revision) REFERENCES article_revisions(workspace_id,article_id,revision)
);
