import type { PoolClient } from "pg";
import { minute, type Calendar } from "./calendar.ts";
import type { Policy } from "./targets.ts";
import { workDue, workingTime } from "./working.ts";

export type Input = {
  version: number;
  at: Date;
  kind: "customer" | "reply" | "note" | "edit" | "receipt";
  calendar?: Calendar;
  targets?: Policy["defaults"];
};
type ResponseInterval = {
  version: number;
  kind: "first" | "next";
  started: number;
  due: number | null;
  finished: number | null;
  finishVersion: number | null;
  counted: number | null;
};
export function responseState(interval: ResponseInterval, at: number) {
  if (interval.due === null) return "unavailable";
  if (interval.finished !== null)
    return interval.finished <= interval.due ? "met" : "missed";
  return at > interval.due ? "overdue" : "waiting";
}
export function responses(events: Input[], asOf: Date) {
  const ledger: ResponseInterval[] = [];
  let answered = false;
  let pending: ResponseInterval | undefined;
  let calendar: Calendar | undefined;
  const seen = new Set<number>();
  for (const event of [...events].sort((a, b) => a.version - b.version)) {
    const { version, at, kind, targets } = event;
    if (at > asOf || seen.has(version)) continue;
    seen.add(version);
    if (kind === "reply") {
      answered = true;
      if (pending && calendar) {
        pending.finished = Math.max(pending.started, at.getTime());
        pending.finishVersion = version;
        pending.counted = workingTime(
          calendar,
          pending.started,
          pending.finished,
        );
        pending = undefined;
      }
    } else if (kind === "customer" && !pending && targets && event.calendar) {
      calendar = event.calendar;
      const type = answered ? "next" : "first";
      pending = {
        version,
        kind: type,
        started: at.getTime(),
        due: workDue(calendar, at.getTime(), targets[type] * minute),
        finished: null,
        finishVersion: null,
        counted: null,
      };
      ledger.push(pending);
    }
  }
  return ledger;
}

// The ticket lock serialises message writers. Use the stored message timestamp for replay,
// including the message that is currently being committed.
export async function syncResponses(c: PoolClient, w: string, id: string) {
  const { rows } = await c.query<Input>(
    `SELECT m.seq AS version,m.created_at AS at,
 CASE WHEN t.requester_id=m.author_id THEN 'customer' ELSE 'reply' END AS kind,
 s.targets,cal.definition AS calendar
 FROM tickets t JOIN messages m ON (m.workspace_id,m.ticket_id)=(t.workspace_id,t.id)
 JOIN members a ON (a.workspace_id,a.id)=(m.workspace_id,m.author_id)
 LEFT JOIN current_selections s ON (s.workspace_id,s.ticket_id,s.version)=(m.workspace_id,m.ticket_id,m.seq)
 LEFT JOIN service_calendars cal ON (cal.workspace_id,cal.revision)=(s.workspace_id,s.calendar_revision)
 WHERE t.workspace_id=$1 AND t.id=$2 AND t.source<>'phone' AND m.visibility='public'
 AND (m.author_id=t.requester_id OR (a.role IN ('admin','agent') AND a.service_id IS NULL))
 AND EXISTS(SELECT 1 FROM current_selections WHERE workspace_id=$1 AND ticket_id=$2)
 ORDER BY m.seq`,
    [w, id],
  );
  if (!rows.length) return;
  const intervals = responses(
    rows,
    rows.reduce((latest, r) => (r.at > latest ? r.at : latest), rows[0].at),
  );
  if (!intervals.length) return;
  await c.query(
    `INSERT INTO service_intervals(workspace_id,ticket_id,version,kind,started_at,due_at,finished_at,finish_version,counted_ms)
 SELECT $1,$2,i.version,i.kind,to_timestamp(i.started/1000.0),to_timestamp(i.due/1000.0),to_timestamp(i.finished/1000.0),i."finishVersion",i.counted
 FROM jsonb_to_recordset($3::jsonb) AS i(version int,kind text,started bigint,due bigint,finished bigint,"finishVersion" int,counted bigint)
 ON CONFLICT(workspace_id,ticket_id,version,kind) DO UPDATE SET
 finished_at=excluded.finished_at,finish_version=excluded.finish_version,counted_ms=excluded.counted_ms
 WHERE service_intervals.finished_at IS NULL AND excluded.finished_at IS NOT NULL`,
    [w, id, JSON.stringify(intervals)],
  );
}

export const replyHistory = `(SELECT json_agg(json_build_object('kind',d.kind,'version',d.version,'started_at',d.started_at,'due_at',d.due_at,
 'finished_at',d.finished_at,'finish_version',d.finish_version,'minutes',d.minutes,'counted_ms',d.counted_ms,'policy_revision',d.policy_revision,
 'calendar_revision',d.calendar_revision,'reason',d.reason,
 'state',CASE WHEN d.due_at IS NULL THEN 'unavailable' WHEN d.finished_at IS NOT NULL THEN
 CASE WHEN d.finished_at<=d.due_at THEN 'met' ELSE 'missed' END WHEN d.due_at<now() THEN 'overdue' ELSE 'waiting' END)
 ORDER BY d.version) FROM current_intervals d
 WHERE (d.workspace_id,d.ticket_id)=(t.workspace_id,t.id) AND d.kind IN ('first','next')) AS replies_due`;
