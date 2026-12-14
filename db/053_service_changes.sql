-- A writer records only identity and audience in its own transaction. A reader assigns stream
-- positions to committed events. Sequence allocation at write time alone would skip late commits.
CREATE TABLE service_changes (
 event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 kind text NOT NULL,
 resource_id uuid NOT NULL,
 previous_group uuid,
 current_group uuid,
 removed boolean NOT NULL,
 position bigint,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(workspace_id,position)
);
CREATE INDEX service_unpublished ON service_changes(workspace_id,event_id) WHERE position IS NULL;

LOCK TABLE tickets,support_groups,contacts,companies,members,ticket_fields,ticket_types,articles IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO service_changes(workspace_id,kind,resource_id,current_group,removed)
 SELECT workspace_id,'tickets',id,group_id,false FROM tickets
 UNION ALL SELECT workspace_id,'groups',id,id,false FROM support_groups WHERE active
 UNION ALL SELECT workspace_id,'contacts',id,NULL,false FROM contacts
 UNION ALL SELECT workspace_id,'companies',id,NULL,false FROM companies
 UNION ALL SELECT workspace_id,'users',id,NULL,false FROM members WHERE active
 UNION ALL SELECT workspace_id,'fields',id,NULL,false FROM ticket_fields f WHERE EXISTS(SELECT 1 FROM ticket_types t WHERE t.workspace_id=f.workspace_id AND t.id=f.type_id AND t.active) AND definition->>'visibility'='public' AND definition->>'active'='true'
 UNION ALL SELECT workspace_id,'articles',id,NULL,false FROM published_articles;

CREATE FUNCTION service_visible(kind text,item jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT item IS NOT NULL AND CASE kind
 WHEN 'articles' THEN item->>'published' IS NOT NULL
 WHEN 'fields' THEN item->'definition'->>'visibility'='public' AND item->'definition'->>'active'='true'
 WHEN 'users' THEN item->>'active'='true'
 WHEN 'groups' THEN item->>'active'='true'
 ELSE true END
$$;
CREATE FUNCTION record_service_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 k text:=TG_ARGV[0];
 prior jsonb:=to_jsonb(OLD);
 current_row jsonb:=to_jsonb(NEW);
 row_data jsonb:=coalesce(current_row,prior);
BEGIN
 IF NOT service_visible(k,prior) AND NOT service_visible(k,current_row) THEN RETURN NULL; END IF;
 IF k='fields' AND NOT EXISTS(SELECT 1 FROM ticket_types WHERE workspace_id=(row_data->>'workspace_id')::uuid AND id=(row_data->>'type_id')::uuid AND active) THEN RETURN NULL; END IF;
 IF k='articles' AND (prior->>'published') IS NOT DISTINCT FROM (current_row->>'published') THEN RETURN NULL; END IF;
 INSERT INTO service_changes(workspace_id,kind,resource_id,previous_group,current_group,removed)
 VALUES ((row_data->>'workspace_id')::uuid,k,(row_data->>'id')::uuid,
   (CASE k WHEN 'tickets' THEN prior->>'group_id' WHEN 'groups' THEN prior->>'id' END)::uuid,
   (CASE k WHEN 'tickets' THEN current_row->>'group_id' WHEN 'groups' THEN current_row->>'id' END)::uuid,
   NOT service_visible(k,current_row));
 RETURN NULL;
END;
$$;
CREATE TRIGGER feed_ticket AFTER INSERT OR UPDATE OR DELETE ON tickets FOR EACH ROW EXECUTE FUNCTION record_service_change('tickets');
CREATE TRIGGER feed_contact AFTER INSERT OR UPDATE OR DELETE ON contacts FOR EACH ROW EXECUTE FUNCTION record_service_change('contacts');
CREATE TRIGGER feed_company AFTER INSERT OR UPDATE OR DELETE ON companies FOR EACH ROW EXECUTE FUNCTION record_service_change('companies');
CREATE TRIGGER feed_group AFTER INSERT OR UPDATE OR DELETE ON support_groups FOR EACH ROW EXECUTE FUNCTION record_service_change('groups');
CREATE TRIGGER feed_user AFTER INSERT OR UPDATE OR DELETE ON members FOR EACH ROW EXECUTE FUNCTION record_service_change('users');
CREATE TRIGGER feed_field AFTER INSERT OR UPDATE OR DELETE ON ticket_fields FOR EACH ROW EXECUTE FUNCTION record_service_change('fields');
CREATE TRIGGER feed_article AFTER INSERT OR UPDATE OR DELETE ON articles FOR EACH ROW EXECUTE FUNCTION record_service_change('articles');
CREATE FUNCTION service_type_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO service_changes(workspace_id,kind,resource_id,removed)
 SELECT workspace_id,'fields',id,NOT NEW.active FROM ticket_fields
 WHERE workspace_id=NEW.workspace_id AND type_id=NEW.id AND definition->>'visibility'='public' AND definition->>'active'='true';
 RETURN NULL;
END;
$$;
CREATE TRIGGER feed_type AFTER UPDATE OF active ON ticket_types FOR EACH ROW
 WHEN(OLD.active IS DISTINCT FROM NEW.active) EXECUTE FUNCTION service_type_change();

CREATE FUNCTION service_document_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO service_changes(workspace_id,kind,resource_id,current_group,removed)
 SELECT DISTINCT t.workspace_id,'tickets',t.id,t.group_id,false FROM tickets t
 JOIN messages m ON (t.workspace_id,t.id)=(m.workspace_id,m.ticket_id)
 JOIN private_objects f ON (m.workspace_id,m.id)=(f.workspace_id,f.message_id)
 WHERE t.workspace_id=NEW.id AND m.visibility='public';
 RETURN NULL;
END;
$$;
CREATE TRIGGER feed_policy AFTER UPDATE OF document_version ON workspaces FOR EACH ROW
 WHEN(OLD.document_version IS DISTINCT FROM NEW.document_version) EXECUTE FUNCTION service_document_change();
