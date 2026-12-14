CREATE TABLE warning_settings (
 workspace_id uuid NOT NULL REFERENCES workspaces(id),
 revision int NOT NULL,
 enabled boolean NOT NULL,
 minutes int NOT NULL CHECK(minutes BETWEEN 1 AND 1440),
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,revision),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES members(workspace_id,id)
);

CREATE TABLE deadline_alerts (
 workspace_id uuid NOT NULL,
 ticket_id uuid NOT NULL,
 version int NOT NULL,
 kind text NOT NULL,
 due_at timestamptz NOT NULL,
 stage text NOT NULL CHECK(stage IN ('warning','escalation')),
 lead_id uuid NOT NULL,
 action_id uuid NOT NULL,
 sent_at timestamptz NOT NULL,
 PRIMARY KEY(workspace_id,ticket_id,version,kind,due_at,stage),
 FOREIGN KEY(workspace_id,ticket_id,version,kind) REFERENCES service_intervals(workspace_id,ticket_id,version,kind),
 FOREIGN KEY(workspace_id,lead_id) REFERENCES members(workspace_id,id),
 FOREIGN KEY(workspace_id,action_id) REFERENCES delayed_actions(workspace_id,id)
);
CREATE INDEX lead_deadlines ON deadline_alerts(workspace_id,lead_id,sent_at DESC);

-- Join current permissions before planning and again when applying a leased action.
CREATE VIEW alert_candidates AS
 SELECT d.workspace_id,d.ticket_id,d.version,d.kind,d.due_at,step.stage,recipient.lead_id,
        t.version AS expected_version,cfg.revision,
        CASE WHEN step.stage='warning' THEN d.due_at-cfg.minutes*interval '1 minute' ELSE d.due_at END AS threshold,
        'deadline:' || encode(sha256(convert_to(concat_ws(':',d.ticket_id,d.kind,d.version,extract(epoch FROM d.due_at),
          step.stage,t.version,cfg.revision,recipient.lead_id,recipient.version,recipient.access_version),'UTF8')),'hex') AS operation_key
 FROM open_deadlines d JOIN tickets t ON (d.workspace_id,d.ticket_id)=(t.workspace_id,t.id)
 CROSS JOIN LATERAL (SELECT enabled,revision,minutes FROM warning_settings WHERE workspace_id=t.workspace_id ORDER BY revision DESC LIMIT 1) cfg
 CROSS JOIN LATERAL (
 SELECT gm.member_id AS lead_id,g.version,m.access_version FROM group_members gm
 JOIN members m ON (m.workspace_id,m.id)=(gm.workspace_id,gm.member_id)
 JOIN support_groups g ON (g.workspace_id,g.id)=(gm.workspace_id,gm.group_id)
 WHERE gm.workspace_id=t.workspace_id AND gm.group_id=t.group_id AND gm.lead AND g.active
 AND staff_can_read(t.workspace_id,gm.member_id,t.group_id,t.assignee_id)
 ORDER BY gm.member_id LIMIT 1
 ) recipient
 CROSS JOIN (VALUES('warning'),('escalation')) AS step(stage)
 WHERE cfg.enabled AND d.due_at IS NOT NULL AND d.paused_at IS NULL;
