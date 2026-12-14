CREATE TABLE articles (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 latest int NOT NULL DEFAULT 1,
 published int,
 version int NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,id)
);
CREATE TABLE article_revisions (
 workspace_id uuid NOT NULL,
 article_id uuid NOT NULL,
 revision int NOT NULL,
 author_id uuid NOT NULL,
 title text NOT NULL,
 category text NOT NULL,
 folder text NOT NULL,
 body text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,article_id,revision),
 FOREIGN KEY(workspace_id,article_id) REFERENCES articles(workspace_id,id),
 FOREIGN KEY(workspace_id,author_id) REFERENCES members(workspace_id,id)
);
ALTER TABLE articles ADD FOREIGN KEY(workspace_id,id,published) REFERENCES article_revisions(workspace_id,article_id,revision);
CREATE VIEW published_articles AS
 SELECT a.workspace_id,a.id,r.revision,r.title,r.category,r.folder,r.body FROM articles a
 JOIN article_revisions r ON (r.workspace_id,r.article_id,r.revision)=(a.workspace_id,a.id,a.published);
