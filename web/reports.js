import { $, api, bind, h, retryKey } from "./common.js";
const day = (n) =>
  new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const headings = {
  team: "Team",
  type: "Request type",
  product: "Product",
  day: "Daily intake",
};
function link(p, field, key) {
  const params = new URLSearchParams(p);
  if (key) params.set(field, key);
  else params.delete(field);
  return "/?reports&" + h(params.toString());
}
function table(kind, p, rows) {
  const entries = rows.filter((row) => row.kind === kind);
  const title = headings[kind];
  const filtered = Boolean(p[kind]);
  return `<section class="panel spaced"><h2>${title}</h2>
 ${filtered ? `<p><a href="${link(p, kind)}">Clear ${title.toLowerCase()} filter</a></p>` : ""}
 ${
   entries.length
     ? `<table class="report"><thead><tr><th scope="col">${kind === "day" ? "Date" : title}</th><th scope="col">New</th><th scope="col">Active</th><th scope="col">Unassigned</th></tr></thead>
 <tbody>${entries.map((r) => `<tr><th scope="row">${kind === "day" || filtered ? h(r.label) : `<a href="${link(p, kind, r.key)}">${h(r.label)}</a>`}</th><td>${r.volume}</td><td>${r.workload}</td><td>${r.unassigned}</td></tr>`).join("")}</tbody></table>`
     : "<p>No matching requests.</p>"
 }</section>`;
}
function outcomes({ elapsed: e, targets }) {
  const name = {
    first: "First reply",
    next: "Next reply",
    resolution: "Resolution",
  };
  const minutes = (n) => (n === null ? "Unavailable" : n + " min");
  return `<section class="panel spaced" id="outcomes">
 <h2>Service outcomes</h2>
 <dl><dt>First public reply · elapsed average</dt><dd>${minutes(e.first_minutes)} across ${e.answered} answered · ${e.unanswered} unanswered · ${e.ineligible} ineligible</dd>
 <dt>Resolution · elapsed average</dt><dd>${minutes(e.resolution_minutes)} across ${e.resolved} resolved · ${e.reopened} reopened and ${e.unresolved} unresolved excluded</dd>
 <dt>Satisfaction · scores of 4 or 5</dt><dd>${e.rated ? e.satisfied + " of " + e.rated + " satisfied" : "No ratings"} · Awaiting or missing feedback ${e.missing} · No current invitation ${e.not_invited}</dd></dl>
 <h3>Working targets</h3>
 ${
   targets
     ? `<dl>${targets.map((m) => `<dt>${name[m.kind]}</dt><dd>${m.completed ? m.met + " of " + m.completed + " met · " + minutes(m.working_minutes) + " average" : "No completed targets"} · ${m.excluded} excluded</dd>`).join("")}</dl>
 <p>Each completed interval counts, including separate resolution cycles. Open intervals and missing deadlines are excluded. Working time skips closed hours and configured resolution holds.</p>`
     : "<p>Unavailable · calendar or targets off.</p>"
 }
 </section>`;
}
export async function reports() {
  const params = new URLSearchParams(location.search);
  const p = {
    from: params.get("from") || day(29),
    to: params.get("to") || day(0),
    zone: params.get("zone") || "UTC",
  };
  for (const name of ["team", "type", "product"])
    if (params.has(name)) p[name] = params.get(name);
  const result = await api("agent/reports?" + new URLSearchParams(p));
  const { enabled, rows } = result;
  history.replaceState(null, "", "/?reports&" + new URLSearchParams(p));
  const total = rows.find((r) => r.kind === "all");
  $("#inbox").innerHTML = `<section class="intake">
 <h1>Workload reports</h1>
 ${document.body.dataset.role === "admin" ? `<form id="report-switch"><div><button class="secondary">${enabled ? "Disable" : "Enable"} reporting</button></div></form>` : ""}
 ${
   enabled
     ? `<form class="panel" id="period"><div class="row">
 <label>From<input type="date" name="from" value="${h(p.from)}" required></label>
 <label>Through<input type="date" name="to" value="${h(p.to)}" required></label></div>
 <label>Time zone<input name="zone" required maxlength="80" value="${h(p.zone)}"></label>
 <p>Up to 93 days inclusive. Use UTC or a name like Europe/London.</p>
 <div class="row"><button>Apply period</button><a href="/?reports">Reset filters</a></div></form>
 <p class="hint">Share the page link to share your filters. Each viewer sees only permitted work.</p>
 <section class="panel spaced"><h2>New requests · ${h(p.zone)}</h2>
 <p id="workload"><strong>${total.volume} new · ${total.workload} active · ${total.unassigned} unassigned</strong></p>
 <p>New counts requests created during the period. Active counts those still open or pending. Unassigned means active with no individual owner, even if a team is set.</p>
 <p>Select a team, type or product to narrow all tables. Product uses a visible, filterable Product choice on the current type.</p></section>
 <details class="panel spaced"><summary>Download aggregate CSV</summary>
 <p>25 rows per page. The first page includes service outcomes in the All requests row. Refresh if the figures change.</p>
 <div class="row">${Array.from({ length: result.pages }, (_, i) => `<a download href="/v1/agent/reports/export?${h(new URLSearchParams({ ...p, page: String(i + 1), revision: result.revision }).toString())}">Download page ${i + 1}</a>`).join("")}</div></details>
 ${outcomes(result.measures)}
 ${Object.keys(headings)
   .map((kind) => table(kind, p, rows))
   .join("")}`
     : "<p>Reporting is off for this workspace.</p>"
 }</section>`;
  const key = retryKey();
  bind($("#report-switch"), async () => {
    const body = { enabled: !enabled };
    await api("admin/reporting", "POST", body, key(body));
    location.reload();
  });
  bind($("#period"), async (values) => {
    const days = (Date.parse(values.to) - Date.parse(values.from)) / 86400000;
    if (days < 0 || days >= 93) throw Error("Choose 1 to 93 days.");
    try {
      new Intl.DateTimeFormat("en", { timeZone: values.zone });
    } catch {
      throw Error("Choose a named time zone.");
    }
    location.assign("/?reports&" + new URLSearchParams({ ...p, ...values }));
  });
}
