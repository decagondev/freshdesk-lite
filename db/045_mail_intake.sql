ALTER TABLE inbound_mail ADD COLUMN admitted_at timestamptz;
CREATE INDEX mail_admissions ON inbound_mail(workspace_id,mailbox,(content->>'address'),admitted_at)
 WHERE admitted_at IS NOT NULL;
