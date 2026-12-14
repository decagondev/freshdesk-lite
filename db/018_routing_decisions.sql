CREATE TABLE routing_decisions (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 version integer,
 position integer CHECK (position BETWEEN 1 AND 20),
 reason text NOT NULL CHECK (reason IN ('disabled','no_match','matched','inactive_target')),
 assignee_id uuid,
 priority text NOT NULL CHECK (priority IN ('low','normal','high','urgent')),
 PRIMARY KEY(workspace_id,ticket_id),
 FOREIGN KEY(workspace_id,ticket_id) REFERENCES tickets(workspace_id,id),
 FOREIGN KEY(workspace_id,version) REFERENCES routing_versions(workspace_id,version),
 FOREIGN KEY(workspace_id,assignee_id) REFERENCES members(workspace_id,id),
 CHECK (version IS NOT NULL OR reason='disabled'),
 CHECK ((position IS NOT NULL) = (reason IN ('matched','inactive_target'))),
 CHECK (assignee_id IS NULL OR reason='matched')
);
