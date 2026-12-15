import { $, api, date, h, showError } from "./common.js";
export async function feedback(team = "", after = "") {
  const query = new URLSearchParams();
  if (team) query.set("team", team);
  if (after) query.set("after", after);
  const report = await api("agent/feedback?" + query);
  const teams = report.teams.filter((g) => !team || g.team === team);
  const count = (key) => teams.reduce((n, group) => n + group[key], 0);
  const name = (g) => h(g.name ?? "No group");
  $("#inbox").innerHTML = `<section class="intake"><h1>Resolution feedback</h1>
 <p>Results follow the current team. Reopened requests stay in the history but their earlier ratings are excluded from totals.</p>
 <label>Current team<select id="feedback-team"><option value="">All visible teams</option>
 ${report.teams.map((g) => `<option value="${h(g.team)}" ${g.team === team ? "selected" : ""}>${name(g)} · ${g.rated} rated</option>`).join("")}
 ${team && !teams.length ? "<option selected disabled>Team unavailable</option>" : ""}</select></label>
 <p role="status">${count("satisfied")} of ${count("rated")} valid ratings scored 4 or 5.</p>
 <h2 tabindex="-1" id="feedback-history">Rating history</h2>
 ${
   report.items
     .map(
       (item) => `<article class="panel spaced">
 <h3><a href="/?ticket=${h(item.ticket_id)}">#${item.number}</a> · ${item.score} / 5</h3>
 <p>${name(item)} · ${date(item.answered_at)}</p>
 ${item.invalidated_at ? "<strong>Reopened · excluded</strong>" : ""}
 ${item.comment ? `<p class="rating-comment">${h(item.comment)}</p>` : ""}
 </article>`,
     )
     .join("") || "<p>No ratings to show.</p>"
 }
 <div class="row">${after ? '<button id="recent">Newest ratings</button>' : ""}${report.next ? '<button id="older">Older ratings</button>' : ""}</div></section>`;
  async function move(group, cursor) {
    $("#inbox").replaceChildren();
    await feedback(group, cursor);
    $("#feedback-history").focus();
  }
  $("#feedback-team").onchange = (e) =>
    move(e.target.value, "").catch(showError);
  if (after) $("#recent").onclick = () => move(team, "").catch(showError);
  if (report.next)
    $("#older").onclick = () => move(team, report.next).catch(showError);
}
