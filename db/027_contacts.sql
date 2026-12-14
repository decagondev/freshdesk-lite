-- author_id identifies the original requester. member_id is a separate, optional association.
CREATE TABLE contacts (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(btrim(name))>0),
 author_id uuid,
 member_id uuid,
 version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,author_id),
 FOREIGN KEY(workspace_id,author_id) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,member_id) REFERENCES members(workspace_id,id)
);
CREATE INDEX contact_members ON contacts(workspace_id,member_id);
CREATE TABLE contact_channels (
 workspace_id uuid NOT NULL,
 contact_id uuid NOT NULL,
 channel text NOT NULL,
 address text NOT NULL,
 evidence text CHECK (evidence IN ('mail','messaging','portal','widget')),
 PRIMARY KEY(workspace_id,contact_id,channel,address),
 FOREIGN KEY(workspace_id,contact_id) REFERENCES contacts(workspace_id,id)
);
CREATE INDEX contact_address ON contact_channels(workspace_id,lower(address));

-- Execute the same projection during upgrade, repair and creation. Never match by address.
CREATE FUNCTION backfill_contacts(w uuid DEFAULT NULL, who uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO contacts(workspace_id,name,author_id,member_id)
 SELECT workspace_id,name,id,CASE WHEN channel IS NULL THEN id END FROM members
 WHERE role='requester' AND (w IS NULL OR workspace_id=w) AND (who IS NULL OR id=who)
 ON CONFLICT(workspace_id,author_id) DO NOTHING;

 INSERT INTO contact_channels(workspace_id,contact_id,channel,address,evidence)
 SELECT m.workspace_id,c.id,coalesce(m.channel,'portal'),coalesce(m.channel_address,m.email),
 CASE WHEN m.channel LIKE 'email:%' THEN 'mail'
      WHEN m.channel='local-messaging' THEN 'messaging'
      WHEN m.channel IS NULL AND EXISTS(SELECT 1 FROM audit_events a WHERE a.workspace_id=m.workspace_id
        AND a.actor_id=m.id AND a.event='login.verified') THEN 'portal'
      WHEN m.channel IS NULL AND EXISTS(SELECT 1 FROM audit_events a WHERE a.workspace_id=m.workspace_id
        AND a.actor_id=m.id AND a.event='widget.verified') THEN 'widget' END
 FROM members m JOIN contacts c ON (c.workspace_id,c.author_id)=(m.workspace_id,m.id)
 WHERE m.role='requester' AND (w IS NULL OR m.workspace_id=w) AND (who IS NULL OR m.id=who)
 AND (m.channel IS NULL OR m.channel LIKE 'email:%' OR m.channel='local-messaging')
 ON CONFLICT DO NOTHING;
END $$;
SELECT backfill_contacts();
CREATE FUNCTION requester_contact() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM backfill_contacts(NEW.workspace_id,NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER contact_created AFTER INSERT ON members FOR EACH ROW
 WHEN (NEW.role='requester') EXECUTE FUNCTION requester_contact();
