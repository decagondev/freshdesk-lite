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
