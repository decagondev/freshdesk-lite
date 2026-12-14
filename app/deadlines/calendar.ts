import { z } from "zod";
import { Problem } from "../http.ts";

export const minute = 60000,
  day = 1440 * minute;
const hm = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);
export const localDate = z.iso
  .date()
  .refine((d) => d >= "2000-01-01" && d <= "2099-12-31");
const shift = z.strictObject({
  day: z.number().int().min(1).max(7),
  start: hm,
  end: hm.or(z.literal("24:00")),
});
export const definition = z.strictObject({
  zone: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[A-Za-z][A-Za-z0-9_+\/-]*$/),
  shifts: z.array(shift).min(1).max(70),
  holidays: z.array(localDate).max(366),
});
export type Calendar = z.infer<typeof definition>;
type Interval = [number, number];
const minutes = (text: string) =>
  Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
const dateKey = (value: number) => new Date(value).toISOString().slice(0, 10);
const zones = new Map<string, Intl.DateTimeFormat>();
function clock(zone: string) {
  const cached = zones.get(zone);
  if (cached) return cached;
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      timeZoneName: "longOffset",
    });
    if (zones.size >= 128) zones.clear();
    zones.set(zone, formatter);
    return formatter;
  } catch {
    throw new Problem(400, "Choose a valid time zone such as Europe/London.");
  }
}
function offset(zone: string, at: number) {
  const text = clock(zone)
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")!.value;
  return text === "GMT"
    ? 0
    : (text[3] === "-" ? -1 : 1) * minutes(text.slice(4)) * minute;
}
export function dayIn(zone: string, at: number) {
  return dateKey(at + offset(zone, at));
}
export function validate(calendar: Calendar) {
  clock(calendar.zone);
  if (new Set(calendar.holidays).size !== calendar.holidays.length)
    throw new Problem(400, "List a holiday only once.");
  const occupied = new Set<number>();
  for (const shift of calendar.shifts) {
    const start = minutes(shift.start),
      end = minutes(shift.end);
    if (start === end)
      throw new Problem(400, "Use different start and end times.");
    for (let m = start; m < (end < start ? end + 1440 : end); m++) {
      const index = ((shift.day - 1) * 1440 + m) % 10080;
      if (occupied.has(index))
        throw new Problem(
          400,
          "Weekly shifts overlap. Check overnight hours too.",
        );
      occupied.add(index);
    }
  }
  return calendar;
}

// Map each constant-offset UTC segment back onto wall time. Gaps have no instants,
// and repeated minutes can map to two distinct intervals. Keep precision to a minute.
const segments = new Map<string, [number, number, number][]>();
function offsets(zone: string, midnight: number) {
  const key = zone + "/" + midnight;
  const saved = segments.get(key);
  if (saved) return saved;
  const result: [number, number, number][] = [];
  const end = midnight + 2 * day;
  let start = midnight - day,
    delta = offset(zone, start);
  for (let at = start + 6 * 60 * minute; at <= end; at += 6 * 60 * minute) {
    const next = offset(zone, at);
    if (delta === next) continue;
    let lo = at - 6 * 60 * minute,
      hi = at;
    while (hi - lo > minute) {
      const mid = lo + Math.floor((hi - lo) / (2 * minute)) * minute;
      if (offset(zone, mid) === delta) lo = mid;
      else hi = mid;
    }
    result.push([start, hi, delta]);
    start = hi;
    delta = next;
  }
  result.push([start, end, delta]);
  if (segments.size >= 4096) segments.clear();
  segments.set(key, result);
  return result;
}
export function windows(calendar: Calendar, date: string): Interval[] {
  const midnight = Date.parse(date + "T00:00:00Z");
  const weekday = new Date(midnight).getUTCDay() || 7;
  if (calendar.holidays.includes(date)) return [];
  const priorOpen = !calendar.holidays.includes(dateKey(midnight - day));
  const hours: Interval[] = [];
  for (const shift of calendar.shifts) {
    const start = minutes(shift.start),
      end = minutes(shift.end);
    if (shift.day === weekday) hours.push([start, end < start ? 1440 : end]);
    if (
      priorOpen &&
      shift.day === (weekday === 1 ? 7 : weekday - 1) &&
      end < start &&
      end > 0
    )
      hours.push([0, end]);
  }
  if (!hours.length) return [];
  const ranges: Interval[] = [];
  for (const [from, to, delta] of offsets(calendar.zone, midnight)) {
    for (const [a, b] of hours) {
      const start = Math.max(from, midnight + a * minute - delta);
      const end = Math.min(to, midnight + b * minute - delta);
      if (start < end) ranges.push([start, end]);
    }
  }
  const merged: Interval[] = [];
  for (const [a, b] of ranges.sort((x, y) => x[0] - y[0])) {
    const last = merged.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}
export function preview(calendar: Calendar, from: string, days = 7) {
  return Array.from({ length: days }, (_, i) => {
    const date = dateKey(Date.parse(from) + i * day);
    const intervals = windows(calendar, date);
    return {
      date,
      holiday: calendar.holidays.includes(date),
      minutes: intervals.reduce((n, [a, b]) => n + (b - a) / minute, 0),
      windows: intervals.map(([a, b]) => ({
        start: new Date(a).toISOString(),
        end: new Date(b).toISOString(),
      })),
    };
  });
}
