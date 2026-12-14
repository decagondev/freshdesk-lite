// Both staff review and the timeline require the original client grant and current routing.
export const currentGrant = `i.version=p.client_version AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp()
 AND 'reply'=ANY(i.scopes) AND (i.group_id IS NULL OR (i.group_id=t.group_id AND EXISTS(
 SELECT 1 FROM support_groups g WHERE g.workspace_id=i.workspace_id AND g.id=i.group_id AND g.active)))`;
export const pendingReplies = `(SELECT json_agg(review) FROM (
 SELECT p.id,i.label,p.proposal AS body,p.audience,p.created_at
 FROM service_commands p JOIN integration_clients i ON (p.workspace_id,p.client_id)=(i.workspace_id,i.id)
 WHERE (p.workspace_id,p.ticket_id,p.ticket_version)=(t.workspace_id,t.id,t.version) AND t.status<>'closed'
 AND p.state='pending' AND p.created_at>clock_timestamp()-interval '1 day' AND ${currentGrant}
 ORDER BY p.created_at,p.id LIMIT 10) review) AS proposals`;
