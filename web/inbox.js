import { $, api, date, h, notice, status } from "./common.js";

export const priorities = ["low", "normal", "high", "urgent"];
export const states = ["open", "pending", "resolved", "closed"];
export function options(list, current) {
  return list
    .map(
      (v) =>
        `<option value="${v}" ${current === v ? "selected" : ""}>${v[0].toUpperCase() + v.slice(1)}</option>`,
    )
    .join("");
}
import { filterOptions, extraFilters, views, bindViews } from "./views.js";
import { deadlineSummary } from "./clocks.js";
import { batch } from "./batch.js";
import { availability } from "./chat.js";
function teamFilter(groups, current) {
  if (!groups.length && !current) return "";
  const choices = [
    { id: "", name: "All groups" },
    { id: "mine", name: "My groups" },
    { id: "none", name: "No group" },
    ...groups,
  ];
  if (current && !choices.some((g) => g.id === current))
    choices.push({ id: current, name: "Unavailable group" });
  return `<label class="group-filter">Support group<select name="group">${choices.map((g) => `<option value="${h(g.id)}" ${current === g.id ? "selected" : ""}>${h(g.name)}</option>`).join("")}</select></label>`;
}
const queues = { all: "All", unassigned: "Unassigned", mine: "Mine" };
export async function inbox() {
  const root = $("#inbox");
  const params = new URLSearchParams(location.search);
  for (const name of [
    "status",
    "deadline",
    "priority",
    "group",
    "type",
    "tag",
    "field",
    "answer",
  ])
    if (!params.get(name)) params.delete(name);
  const result = await api("agent/tickets?" + params);
  const applied = result.selected
    ? new URLSearchParams(result.selected.filters)
    : params;
  const queue = applied.get("queue") || "all";
  function page(q, before) {
    const next = new URLSearchParams(params);
    next.set("queue", q);
    if (before) next.set("before", before);
    else next.delete("before");
    return "/?" + h(next.toString());
  }
  root.innerHTML = `<div class="line"><div><span class="eyebrow">Team workspace</span><h1>Inbox</h1></div>
 <a class="button secondary" href="${h(location.search || "/")}">Refresh</a></div>
 <div class="row" id="presence"></div>
 <div class="tray"><aside aria-label="Queues">${Object.entries(queues)
   .map(
     ([q, label]) =>
       `<a href="${page(q)}" ${queue === q ? 'aria-current="page"' : ""}>${label} <span>${result.counts[q]}</span></a>`,
   )
   .join("")}</aside>
 <section class="panel queue">${views(result)}<form class="row filters" method="get">
 <input type="hidden" name="queue" value="${queue}">
 <label class="search">Find a ticket<input type="search" name="q" maxlength="160" placeholder="#123 or subject" value="${h(applied.get("q") || "")}"></label>
 ${teamFilter(result.groups, applied.get("group")?.toLowerCase())}
 ${extraFilters(result, applied)}
 <label class="group-filter">Status<select name="status"><option value="">Any status</option>${filterOptions([...states.map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) })), ...result.statuses], applied.get("status"))}</select></label>
 <label>Priority<select name="priority"><option value="">Any priority</option>${options(priorities, applied.get("priority"))}</select></label>
 <button>Apply</button><a href="/">Reset</a></form>
 <a href="/v1/agent/export?${h(params.toString())}" download>Download this page (JSON)</a>
 <p role="status" id="feedback" tabindex="-1"></p>
 ${
   result.tickets
     .map(
       (t) => `<article class="ticket">
 <div><strong><a href="/?${h(new URLSearchParams([...params, ["ticket", t.id]]).toString())}">#${t.number} · ${h(t.subject)}</a></strong>${t.follow_up ? "<strong> · Follow-up due</strong>" : ""}<p class="hint">${t.status_label ? h(t.status_label) + " · " : ""}${h(t.requester)} · ${date(t.updated_at)}${t.group_name ? " · " + h(t.group_name) : ""}</p>${deadlineSummary(t.deadlines)}${t.tags.length ? `<p class="hint">${t.tags.map(h).join(" · ")}</p>` : ""}</div>
 <div class="row">${status(t.status)}<span class="priority ${t.priority}">${t.priority}</span></div>
 <div>${t.assignee ? h(t.assignee) : t.status === "closed" ? "Unassigned" : !t.eligible ? "Team members only" : `<button class="secondary" data-claim="${t.id}" aria-label="Claim #${t.number}">Claim</button>`}</div></article>`,
     )
     .join("") ||
   '<p class="empty">No tickets match these filters. <a href="/">Reset filters</a></p>'
 }
 <div class="line">${params.has("before") ? `<a href="${page(queue)}">Newest</a>` : ""}
 ${result.next ? `<a href="${page(queue, result.next)}">Older tickets →</a>` : ""}</div>
 </section></div>`;
  bindViews(result, applied);
  batch(result.tickets);
  availability($("#presence"));
  for (const button of root.querySelectorAll("[data-claim]")) {
    const t = result.tickets.find((t) => t.id === button.dataset.claim);
    const key = crypto.randomUUID();
    button.onclick = async () => {
      notice();
      root.querySelectorAll("[data-claim]").forEach((b) => (b.disabled = true));
      let feedback = `You claimed #${t.number}.`;
      try {
        await api(
          "agent/tickets/" + t.id,
          "PATCH",
          { assignee_id: document.body.dataset.actor },
          { "If-Match": '"' + t.version + '"', "Idempotency-Key": key },
        );
      } catch (error) {
        if (error.status === 422)
          feedback = "Membership changed. Check the refreshed team queue.";
        else if (error.status === 412 || error.status === 409)
          feedback = `Ticket #${t.number} changed before you could claim it. The queue has been refreshed.`;
        else {
          notice(
            error.status
              ? error.message
              : "Connection interrupted. Retry the claim.",
          );
          root
            .querySelectorAll("[data-claim]")
            .forEach((b) => (b.disabled = false));
          return;
        }
      }
      try {
        await inbox();
        $("#feedback").textContent = feedback;
        $("#feedback").focus();
      } catch {
        notice("Refresh the inbox to see the latest assignments.");
      }
    };
  }
}
