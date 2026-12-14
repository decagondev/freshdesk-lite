ALTER TABLE workspaces ADD COLUMN mail_paused boolean NOT NULL DEFAULT false;
ALTER TABLE workspaces ADD COLUMN mail_route boolean NOT NULL DEFAULT true;
CREATE TABLE mail_reviews(
 mail_id uuid PRIMARY KEY REFERENCES inbound_mail(id),
 workspace_id uuid NOT NULL,
 reviewer uuid NOT NULL,
 reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 300),
 action text NOT NULL CHECK(action IN ('new','match','dismiss')),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace_id,reviewer) REFERENCES members(workspace_id,id)
);
