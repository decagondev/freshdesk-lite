import { h } from "./common.js";
const instant = (value) =>
  new Date(value).toISOString().slice(0, 19).replace("T", " ") + " UTC";
const names = { first: "First reply", next: "Next reply" };
function summary(item) {
  if (!item.due_at) return names[item.kind] + " · Check calendar coverage";
  return (
    names[item.kind] +
    " · " +
    (item.state === "waiting" ? "due" : item.state) +
    " · " +
    instant(item.due_at)
  );
}
export function clocks(ticket) {
  const rows = ticket.replies_due ?? [];
  if (!rows.length) return "";
  const pending = rows.find((r) => !r.finished_at);
  return `<section class="spaced" id="service-clocks">
 ${pending ? `<strong>${h(summary(pending))}</strong>` : ""}
 <details><summary>Reply history (${rows.length})</summary>
 ${rows
   .map(
     (
       r,
     ) => `<p>${h(summary(r))}<br>Started ${instant(r.started_at)} · ${r.minutes} working minutes
 ${r.finished_at ? `<br>Answered ${instant(r.finished_at)} · ${Math.round(r.counted_ms / 600) / 100} working minutes used` : ""}
 <br>Policy v${r.policy_revision} · Calendar v${r.calendar_revision} · ${h(r.reason.replaceAll("_", " "))}</p>`,
   )
   .join("")}</details></section>`;
}
const minutes = (ms) => Math.round(ms / 600) / 100;
export function resolutions(ticket) {
  const cycles = ticket.cycles ?? [];
  if (!cycles.length) return "";
  const current = cycles.at(-1);
  function caption(c) {
    const state = c.state === "waiting" ? "due" : c.state;
    return (
      "Resolution · " + state + (c.due !== null ? " · " + instant(c.due) : "")
    );
  }
  return `<section id="resolution-clocks">
 <strong>${h(caption(current))}</strong>
 <details><summary>Resolution history (${cycles.length})</summary>
 ${cycles
   .map(
     (c) => `<h3>${h(caption(c))}</h3>
 <p>Policy v${c.policy_revision} · Calendar v${c.calendar_revision}<br>${minutes(c.counted)} of ${c.minutes} working minutes counted · ${minutes(c.excluded)} paused · ${minutes(c.outside)} outside hours</p>
 <ol>${c.segments
   .map(
     (s) => `<li>${h(s.label)} · ${instant(s.from)} to ${instant(s.to)}
 <br>${minutes(s.counted)} min counted · ${minutes(s.paused)} paused · ${minutes(s.outside)} outside hours</li>`,
   )
   .join("")}</ol>`,
   )
   .join("")}
 </details></section>`;
}
export function deadlineSummary(items) {
  if (!items?.length) return "";
  const labels = {
    due: "Due within 60 minutes",
    overdue: "Overdue",
    later: "Due later",
    paused: "Paused",
    unavailable: "Check calendar",
  };
  return `<details class="deadline">
 <summary>${items.map((c) => h((names[c.kind] ?? "Resolution") + " · " + labels[c.state] + (c.paused_at && c.state !== "paused" ? " · Paused" : ""))).join("<br>")}</summary>
 ${items
   .map(
     (
       c,
     ) => `<p>${h(names[c.kind] ?? "Resolution")} · ${c.minutes} working minutes<br>
 ${c.due_at ? "Due " + instant(c.due_at) + "<br>" : ""}${c.paused_at ? "Paused since " + instant(c.paused_at) + "<br>" : ""}
 ${h(c.reason.replaceAll("_", " "))} · Policy v${c.policy_revision} · Calendar v${c.calendar_revision}</p>`,
   )
   .join("")}
 <p>Open the ticket for the full clock history.</p></details>`;
}
