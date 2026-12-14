-- The primary job holds the reviewed envelope and visible headers. Copies have independent receipts.
ALTER TABLE mail_outbox DROP CONSTRAINT mail_outbox_workspace_id_message_id_key,
 ADD COLUMN copy_index smallint NOT NULL DEFAULT 0 CHECK(copy_index BETWEEN 0 AND 10),
 ADD UNIQUE(workspace_id,message_id,copy_index);
CREATE UNIQUE INDEX mail_one_envelope ON mail_outbox(workspace_id,message_id,(payload->>'to'));

CREATE FUNCTION protect_envelope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.workspace_id,NEW.ticket_id,NEW.message_id,NEW.mailbox,NEW.copy_index,NEW.payload)
    IS DISTINCT FROM (OLD.id,OLD.workspace_id,OLD.ticket_id,OLD.message_id,OLD.mailbox,OLD.copy_index,OLD.payload) THEN
   RAISE EXCEPTION 'Queued email content is immutable';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER frozen_envelope BEFORE UPDATE ON mail_outbox
 FOR EACH ROW EXECUTE FUNCTION protect_envelope();
