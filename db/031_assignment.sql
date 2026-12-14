ALTER TABLE tickets ADD COLUMN group_id uuid,
 ADD FOREIGN KEY(workspace_id,group_id) REFERENCES support_groups(workspace_id,id);
CREATE INDEX group_inbox ON tickets(workspace_id,group_id,number DESC);
CREATE INDEX staff_inbox ON tickets(workspace_id,assignee_id,number DESC);
