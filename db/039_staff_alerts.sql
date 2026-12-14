ALTER TABLE members ADD COLUMN notify_assignments boolean NOT NULL DEFAULT false,
 ADD COLUMN notify_replies boolean NOT NULL DEFAULT false;
CREATE INDEX staff_notification_pending ON notification_outbox(workspace_id,member_id) WHERE audience='staff' AND state='queued';
