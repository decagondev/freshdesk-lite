ALTER TABLE inbound_mail ADD UNIQUE(workspace_id,id);
ALTER TABLE private_objects ALTER COLUMN owner_id DROP NOT NULL,
 ADD COLUMN inbound_id uuid,
 ADD FOREIGN KEY(workspace_id,inbound_id) REFERENCES inbound_mail(workspace_id,id),
 ADD CHECK((owner_id IS NULL)=(inbound_id IS NOT NULL));
