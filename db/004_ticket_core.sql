ALTER TABLE workspaces ADD COLUMN last_ticket integer NOT NULL DEFAULT 0;
CREATE TABLE tickets (
  workspace_id uuid NOT NULL REFERENCES workspaces(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  number integer NOT NULL,
  requester_id uuid NOT NULL,
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 160),
  source text NOT NULL DEFAULT 'portal',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','pending','resolved','closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  assignee_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,number),
  FOREIGN KEY(workspace_id,requester_id) REFERENCES members(workspace_id,id),
  FOREIGN KEY(workspace_id,assignee_id) REFERENCES members(workspace_id,id)
);
CREATE INDEX ticket_inbox ON tickets(workspace_id, updated_at DESC, id DESC);
CREATE INDEX ticket_owner ON tickets(workspace_id, requester_id, created_at DESC, id DESC);

CREATE TABLE messages (
  workspace_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  seq integer NOT NULL,
  author_id uuid NOT NULL,
  visibility text NOT NULL CHECK (visibility IN ('public','private')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 10000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id,id),
  UNIQUE (workspace_id,ticket_id,seq),
  FOREIGN KEY (workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
  FOREIGN KEY (workspace_id,author_id) REFERENCES members(workspace_id,id)
);
CREATE TABLE receipts (
  workspace_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  operation text NOT NULL,
  request_key text NOT NULL,
  fingerprint text NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id,actor_id,operation,request_key),
  FOREIGN KEY (workspace_id,actor_id) REFERENCES members(workspace_id,id)
);
