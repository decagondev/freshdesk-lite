import { type Calendar, day, dayIn, windows } from "./calendar.ts";

// All calculations use elapsed milliseconds inside the published local intervals.
// A very sparse calendar cannot stall ticket intake indefinitely.
function* periods(calendar: Calendar, from: number, until: number) {
  const start = Date.parse(dayIn(calendar.zone, from));
  for (let local = start; local < until + day; local += day) {
    for (const [start, end] of windows(
      calendar,
      new Date(local).toISOString().slice(0, 10),
    )) {
      if (end > from && start < until)
        yield [Math.max(start, from), Math.min(end, until)] as const;
    }
  }
}
export function workDue(calendar: Calendar, from: number, remaining: number) {
  if (remaining <= 0) return from;
  for (const [a, b] of periods(calendar, from, from + 1098 * day)) {
    if (remaining <= b - a) return a + remaining;
    remaining -= b - a;
  }
  return null;
}
export function workingTime(calendar: Calendar, from: number, to: number) {
  if (to <= from) return 0;
  let result = 0;
  for (const [a, b] of periods(calendar, from, to)) result += b - a;
  return result;
}
