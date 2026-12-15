// Append to the same authorised ticket set as the intake counts.
// Aggregate intervals separately so extra reply cycles never multiply ratings.
export const outcomes = `, events AS (
 SELECT s.id,s.created_at,s.source,first_message.at AS requested,reply.at AS answered,
 changes.resolved,coalesce(changes.reopened,false) AS reopened,v.score,v.id AS invitation
 FROM selected s
 LEFT JOIN LATERAL (
 SELECT m.seq,m.created_at AS at FROM messages m
 WHERE (m.workspace_id,m.ticket_id)=(s.workspace_id,s.id) AND m.author_id=s.requester_id
 AND m.visibility='public' AND s.source<>'phone' ORDER BY seq LIMIT 1
 ) first_message ON true
 LEFT JOIN LATERAL (
 SELECT m.created_at AS at FROM messages m
 JOIN members a ON (a.workspace_id,a.id)=(m.workspace_id,m.author_id)
 WHERE (m.workspace_id,m.ticket_id)=(s.workspace_id,s.id) AND m.visibility='public'
 AND a.role IN ('agent','admin') AND a.service_id IS NULL AND m.seq>first_message.seq
 ORDER BY m.seq LIMIT 1
 ) reply ON true
 LEFT JOIN LATERAL (
 SELECT min(recorded_at) FILTER(WHERE after_values->>'status'='resolved' AND before_values->>'status'<>'resolved') AS resolved,
 bool_or(before_values->>'status'='resolved' AND after_values->>'status'='open') AS reopened
 FROM ticket_changes c WHERE (c.workspace_id,c.ticket_id)=(s.workspace_id,s.id)
 ) changes ON true
 LEFT JOIN surveys v ON (v.workspace_id,v.ticket_id)=(s.workspace_id,s.id) AND v.invalidated_at IS NULL
), elapsed AS (
 SELECT count(answered) AS answered,
 round(avg(greatest(0,extract(epoch FROM answered-requested))/60) FILTER(WHERE answered IS NOT NULL),1) AS first_minutes,
 count(*) FILTER(WHERE requested IS NOT NULL AND answered IS NULL) AS unanswered,
 count(*) FILTER(WHERE requested IS NULL) AS ineligible,
 count(resolved) FILTER(WHERE NOT reopened) AS resolved,
 round(avg(greatest(0,extract(epoch FROM resolved-created_at))/60) FILTER(WHERE resolved IS NOT NULL AND NOT reopened),1) AS resolution_minutes,
 count(*) FILTER(WHERE reopened) AS reopened,
 count(*) FILTER(WHERE NOT reopened AND resolved IS NULL) AS unresolved,
 count(score) AS rated,count(*) FILTER(WHERE score>=4) AS satisfied,
 count(*) FILTER(WHERE invitation IS NOT NULL AND score IS NULL) AS missing,
 count(*) FILTER(WHERE invitation IS NULL) AS not_invited
 FROM events
), intervals AS (
 SELECT d.kind,d.finished_at,d.due_at,d.counted_ms,d.finished_at IS NOT NULL AND d.due_at IS NOT NULL AS eligible
 FROM current_intervals d JOIN selected s ON (d.workspace_id,d.ticket_id)=(s.workspace_id,s.id)
), measures AS (
 SELECT k.kind,count(*) FILTER(WHERE eligible) AS completed,
 count(*) FILTER(WHERE eligible AND finished_at<=due_at) AS met,
 count(*) FILTER(WHERE NOT eligible) AS excluded,
 round((avg(counted_ms) FILTER(WHERE eligible))/60000,1) AS working_minutes
 FROM (VALUES('first'),('next'),('resolution')) AS k(kind) LEFT JOIN intervals i USING(kind)
 GROUP BY k.kind
)
 SELECT row_to_json(e) AS elapsed,CASE WHEN
 (SELECT enabled FROM service_policies WHERE workspace_id=$1 ORDER BY revision DESC LIMIT 1) AND
 (SELECT enabled FROM service_calendars WHERE workspace_id=$1 ORDER BY revision DESC LIMIT 1)
 THEN (SELECT json_agg(m ORDER BY kind) FROM measures m) END AS targets FROM elapsed e`;
