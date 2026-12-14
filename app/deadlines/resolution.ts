import type { PoolClient } from "pg";
import { minute, type Calendar } from "./calendar.ts";
import { workingTime, workDue } from "./working.ts";
import { pinTargets } from "./targets.ts";

export type Transition = {
  version: number;
  at: string;
  status: string;
  label: string;
  paused: boolean;
};
type Cycle = {
  version: number;
  started_at: string;
  minutes: number;
  calendar: Calendar;
  history: Transition[];
};

export function resolution(cycle: Cycle, asOf: Date) {
  const { calendar, history } = cycle;
  const target = cycle.minutes * minute;
  let cursor = Date.parse(cycle.started_at);
  let due = workDue(calendar, cursor, target);
  let pause: number | null = null;
  let counted = 0,
    excluded = 0,
    outside = 0;
  let label = "Open";
  let finish: Transition | null = null;
  const segments = [];
  const events = history
    .filter((e) => Date.parse(e.at) <= +asOf)
    .sort((a, b) => a.version - b.version);
  let previous = cycle.version;
  for (const next of [...events, null]) {
    if (next && next.version <= previous) continue;
    const at = Math.max(cursor, next ? Date.parse(next.at) : +asOf);
    const working = workingTime(calendar, cursor, at);
    const off = at - cursor - working;
    const held = pause !== null;
    if (held) excluded += working;
    else counted += working;
    outside += off;
    segments.push({
      label,
      from: cursor,
      to: at,
      counted: held ? 0 : working,
      paused: held ? working : 0,
      outside: off,
    });
    if (!next) break;
    previous = next.version;
    cursor = at;
    label = next.label;
    if (next.paused) pause ??= at;
    else if (held) {
      // Preserve a breach that existed before a hold. Only unused time moves forward.
      if (due === null || pause! <= due)
        due = workDue(calendar, at, Math.max(0, target - counted));
      pause = null;
    }
    if (next.status === "resolved" || next.status === "closed") {
      finish = next;
      break;
    }
  }
  const late =
    due !== null && (finish ? Date.parse(finish.at) : (pause ?? +asOf)) > due;
  const state =
    due === null
      ? "unavailable"
      : finish
        ? late
          ? "missed"
          : "met"
        : late
          ? "overdue"
          : pause !== null
            ? "paused"
            : "waiting";
  return {
    state,
    due: pause !== null && !late ? null : due,
    paused_at: pause,
    finish,
    counted,
    excluded,
    outside,
    segments,
  };
}

export async function syncResolution(c: PoolClient, w: string, id: string) {
  const {
    rows: [cycle],
  } = await c.query<Cycle>(
    `SELECT s.version,coalesce(ch.recorded_at,t.created_at) AS started_at,cal.definition AS calendar,
 (s.targets->>'resolution')::int AS minutes,coalesce((SELECT json_agg(json_build_object(
 'version',x.version,'at',x.recorded_at,'status',x.after_values->>'status',
 'label',coalesce(x.after_values->>'status_label',x.after_values->>'status'),
 'paused',x.after_values->>'status'='pending' AND coalesce(x.after_values->>'status_id','pending')=ANY(p.pauses)) ORDER BY x.version)
 FROM ticket_changes x WHERE x.workspace_id=t.workspace_id AND x.ticket_id=t.id AND x.version>s.version
 AND (x.before_values->>'status' IS DISTINCT FROM x.after_values->>'status' OR x.before_values->>'status_id' IS DISTINCT FROM x.after_values->>'status_id')),'[]'::json) AS history
 FROM current_selections s JOIN tickets t ON (s.workspace_id,s.ticket_id)=(t.workspace_id,t.id)
 LEFT JOIN ticket_changes ch ON (ch.workspace_id,ch.ticket_id,ch.version)=(s.workspace_id,s.ticket_id,s.version)
 JOIN service_policies p ON (s.workspace_id,s.policy_revision)=(p.workspace_id,p.revision)
 JOIN service_calendars cal ON (s.workspace_id,s.calendar_revision)=(cal.workspace_id,cal.revision)
 WHERE s.workspace_id=$1 AND s.ticket_id=$2 AND (s.version=1 OR
 (ch.before_values->>'status'='resolved' AND ch.after_values->>'status'='open'))
 ORDER BY s.version DESC LIMIT 1`,
    [w, id],
  );
  if (!cycle) return;
  cycle.started_at = new Date(cycle.started_at).toISOString();
  const last = cycle.history.at(-1);
  const result = resolution(cycle, new Date(last?.at ?? cycle.started_at));
  const asDate = (at: number | null) => (at === null ? null : new Date(at));
  await c.query(
    `INSERT INTO service_intervals(workspace_id,ticket_id,version,kind,started_at,due_at,finished_at,finish_version,paused_at,counted_ms,history)
 VALUES($1,$2,$3,'resolution',$4,$5,$6,$7,$8,$9,$10)
 ON CONFLICT(workspace_id,ticket_id,version,kind) DO UPDATE SET due_at=excluded.due_at,finished_at=excluded.finished_at,
 finish_version=excluded.finish_version,paused_at=excluded.paused_at,counted_ms=excluded.counted_ms,history=excluded.history
 WHERE service_intervals.finished_at IS NULL AND service_intervals.history IS DISTINCT FROM excluded.history`,
    [
      w,
      id,
      cycle.version,
      cycle.started_at,
      asDate(result.due),
      result.finish?.at ?? null,
      result.finish?.version ?? null,
      asDate(result.paused_at),
      result.counted,
      JSON.stringify(cycle.history),
    ],
  );
}
export async function resolutionChange(
  c: PoolClient,
  w: string,
  id: string,
  version: number,
  before: string,
  after: string,
) {
  if (before === "resolved" && after === "open")
    await pinTargets(c, w, id, version);
  await syncResolution(c, w, id);
}
export const resolutionHistory = `(SELECT json_agg(json_build_object(
 'version',d.version,'started_at',d.started_at,'minutes',d.minutes,'policy_revision',d.policy_revision,'calendar_revision',d.calendar_revision,
 'history',d.history,'calendar',cal.definition) ORDER BY d.version)
 FROM current_intervals d JOIN service_calendars cal ON (d.workspace_id,d.calendar_revision)=(cal.workspace_id,cal.revision)
 WHERE (d.workspace_id,d.ticket_id)=(t.workspace_id,t.id) AND d.kind='resolution') AS cycles`;

export function explainCycles(cycles: Cycle[] | null, at: Date) {
  return (cycles ?? []).map((cycle) => {
    const { calendar, history, ...info } = cycle;
    return { ...info, ...resolution(cycle, at) };
  });
}
