// Offline qualification only. The calculator has no pool, delivery adapter or workspace.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { minute } from "../app/deadlines/calendar.ts";
import {
  responses,
  responseState,
  type Input,
} from "../app/deadlines/responses.ts";
import { resolution } from "../app/deadlines/resolution.ts";

type ReplyCase = {
  name: string;
  asOf: string;
  events: [number, Input["kind"] | "off", string][];
  expected: [string, number, string, number | null, string][];
};
type ResolutionCase = {
  name: string;
  start: string;
  holidays: string[];
  events: [string, string][];
  due: string;
  outcome: string;
  counted: number;
  paused: number;
  outside: number;
};
const calendar = {
  zone: "Europe/London",
  shifts: [1, 2, 3, 4, 5].map((day) => ({ day, start: "09:00", end: "17:00" })),
  holidays: [] as string[],
};
const targets = { first: 120, next: 60, resolution: 480 };
const utc = (n: number | null) =>
  n === null ? null : new Date(n).toISOString();
export function labels() {
  const load = (file: string) =>
    JSON.parse(
      readFileSync(
        new URL("../evals/" + file + ".json", import.meta.url),
        "utf8",
      ),
    );
  return {
    reply: load("responses") as ReplyCase[],
    resolution: load("resolution") as ResolutionCase[],
  };
}
export function shadow(samples = labels()) {
  if (!samples.reply.length || !samples.resolution.length)
    throw Error("Missing clock labels");
  const differences: {
    case: string;
    field: string;
    expected: unknown;
    actual: unknown;
  }[] = [];
  function compare(
    name: string,
    field: string,
    expected: unknown,
    actual: unknown,
  ) {
    if (!isDeepStrictEqual(expected, actual))
      differences.push({ case: name, field, expected, actual });
  }
  for (const item of samples.reply) {
    const asOf = new Date(item.asOf);
    const events: Input[] = item.events.map(([version, kind, at]) => ({
      version,
      kind: kind === "off" ? "customer" : kind,
      at: new Date(at),
      ...(kind === "customer" ? { targets, calendar } : {}),
    }));
    const ledger = responses(events, asOf);
    compare(item.name, "interval count", item.expected.length, ledger.length);
    item.expected.forEach(([kind, version, due, finish, state], index) => {
      const row = ledger[index];
      if (!row) return;
      compare(
        item.name,
        "reply " + (index + 1),
        { kind, version, due: utc(Date.parse(due)), finish, state },
        {
          kind: row.kind,
          version: row.version,
          due: utc(row.due),
          finish: row.finishVersion,
          state: responseState(row, +asOf),
        },
      );
    });
  }
  for (const item of samples.resolution) {
    const history = item.events.map(([at, label], index) => ({
      version: index + 2,
      at,
      label,
      status: label === "resolved" || label === "open" ? label : "pending",
      paused: label === "supplier" || label === "customer",
    }));
    const result = resolution(
      {
        version: 1,
        started_at: item.start,
        minutes: targets.resolution,
        calendar: { ...calendar, holidays: item.holidays },
        history,
      },
      new Date(history.at(-1)!.at),
    );
    compare(
      item.name,
      "resolution due",
      utc(Date.parse(item.due)),
      utc(result.due),
    );
    compare(item.name, "outcome", item.outcome, result.state);
    compare(
      item.name,
      "working minutes",
      item.counted,
      result.counted / minute,
    );
    compare(item.name, "paused minutes", item.paused, result.excluded / minute);
    compare(
      item.name,
      "outside minutes",
      item.outside,
      result.outside / minute,
    );
  }
  return {
    delivery: false,
    timelines: samples.reply.length + samples.resolution.length,
    differences,
  };
}
if (import.meta.main) {
  const report = shadow();
  console.log(JSON.stringify(report, null, 2));
  if (report.differences.length) process.exitCode = 1;
}
