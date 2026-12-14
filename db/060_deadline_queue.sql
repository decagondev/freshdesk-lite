-- The transaction timestamp keeps page rows, saved filters and badges consistent.
CREATE VIEW open_deadlines AS
 SELECT d.*,CASE
   WHEN d.due_at<now() THEN 'overdue'
   WHEN d.paused_at IS NOT NULL THEN 'paused'
   WHEN d.due_at IS NULL THEN 'unavailable'
   WHEN d.due_at<=now()+interval '60 minutes' THEN 'due'
   ELSE 'later' END AS state
 FROM current_intervals d JOIN tickets t ON (d.workspace_id,d.ticket_id)=(t.workspace_id,t.id)
 WHERE d.finished_at IS NULL AND t.status IN ('open','pending');
