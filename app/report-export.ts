import { createHash } from "node:crypto";
import { Problem } from "./http.ts";
import type { Period, Row } from "./reports.ts";

type Measures = {
  elapsed: Record<string, number | null>;
  targets: Array<{
    kind: string;
    completed: number;
    met: number;
    excluded: number;
    working_minutes: number | null;
  }> | null;
};
type Aggregate = { period: Period; rows: Row[]; measures: Measures };
const size = 25;
export function versioned(data: Aggregate) {
  const revision = createHash("sha256")
    .update(JSON.stringify(data))
    .digest("hex");
  return { ...data, revision, pages: Math.ceil(data.rows.length / size) };
}
export function pageOf(
  report: ReturnType<typeof versioned>,
  page: number,
  revision?: string,
) {
  if ((page > 1 || revision !== undefined) && report.revision !== revision)
    throw new Problem(409, "Report changed. Refresh and start again.");
  if (page > report.pages) throw new Problem(404, "No such report page.");
  return {
    ...report,
    page,
    rows: report.rows.slice((page - 1) * size, page * size),
  };
}
function cell(value: unknown) {
  const text = String(value ?? "").replace(/[\r\n\t]/g, " ");
  const prefix = /^[\s\u0000-\u001f]*[=+@\-＝＋－＠]/u.test(text) ? "'" : "";
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}
const elapsed = [
  "answered",
  "first_minutes",
  "unanswered",
  "ineligible",
  "resolved",
  "resolution_minutes",
  "reopened",
  "unresolved",
  "rated",
  "satisfied",
  "missing",
  "not_invited",
];
const clocks = ["first", "next", "resolution"];
export function csv(report: ReturnType<typeof pageOf>) {
  const { period: p, measures: m } = report;
  const headers = [
    "from",
    "to",
    "zone",
    "dimension",
    "label",
    "new",
    "active",
    "unassigned",
    ...elapsed,
    "targets_enabled",
    ...clocks.flatMap((k) =>
      ["completed", "met", "excluded", "working_minutes"].map(
        (name) => k + "_" + name,
      ),
    ),
  ];
  const measures = [
    ...elapsed.map((key) => m.elapsed[key]),
    m.targets !== null,
    ...clocks.flatMap((k) => {
      const row = m.targets?.find((t) => t.kind === k);
      return [row?.completed, row?.met, row?.excluded, row?.working_minutes];
    }),
  ];
  const lines = report.rows.map((r) => [
    p.from,
    p.to,
    p.zone,
    r.kind,
    r.label,
    r.volume,
    r.workload,
    r.unassigned,
    ...(r.kind === "all" ? measures : measures.map(() => null)),
  ]);
  return (
    [headers, ...lines].map((line) => line.map(cell).join(",")).join("\r\n") +
    "\r\n"
  );
}
