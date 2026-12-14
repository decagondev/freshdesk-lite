CREATE TABLE change_subscriptions (
 workspace_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 client_id uuid NOT NULL,
 destination text NOT NULL CHECK(destination IN ('local-events','local-archive')),
 kind text NOT NULL CHECK(kind IN ('tickets','groups','users','contacts','companies','articles','fields')),
 state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','paused','removed')),
 checkpoint bigint NOT NULL DEFAULT 0,
 version int NOT NULL DEFAULT 1,
 key_version int NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,client_id) REFERENCES integration_clients(workspace_id,id)
);
CREATE UNIQUE INDEX live_subscription ON change_subscriptions(workspace_id,client_id,destination,kind) WHERE state<>'removed';
CREATE TABLE change_deliveries (
 workspace_id uuid NOT NULL,
 subscription_id uuid NOT NULL,
 event_id uuid NOT NULL DEFAULT gen_random_uuid(),
 change_id bigint NOT NULL REFERENCES service_changes(event_id),
 position bigint NOT NULL,
 action text NOT NULL CHECK(action IN ('remove','refresh')),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','review','delivered','cancelled')),
 attempts int NOT NULL DEFAULT 0,
 replays int NOT NULL DEFAULT 0,
 outcome text,
 due timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,event_id),
 UNIQUE(workspace_id,subscription_id,change_id),
 FOREIGN KEY(workspace_id,subscription_id) REFERENCES change_subscriptions(workspace_id,id)
);
CREATE INDEX change_due ON change_deliveries(due,position) WHERE state='queued';

CREATE FUNCTION stop_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE change_deliveries SET state='cancelled' WHERE workspace_id=NEW.workspace_id AND subscription_id=NEW.id AND state IN ('queued','review');
 RETURN NULL;
END;
$$;
CREATE TRIGGER stop_subscription AFTER UPDATE OF state ON change_subscriptions FOR EACH ROW WHEN(NEW.state='removed') EXECUTE FUNCTION stop_changes();

-- Independent simulated receiver. A sender rollback cannot undo an accepted reference.
CREATE TABLE local_change_receipts (
 workspace_id uuid NOT NULL,
 subscription_id uuid NOT NULL,
 event_id uuid NOT NULL,
 payload jsonb NOT NULL,
 key_version int NOT NULL,
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,subscription_id,event_id)
);
