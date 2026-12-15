import { $, api, bind, h, retryKey } from "./common.js";
import { schedule } from "./schedule.js";
import { formEditor } from "./forms.js";
import { options, states } from "./inbox.js";
const path = "admin/statuses";
function editor(row) {
  return `<form id="status-${row?.id ?? "new"}">
 <label>Status label<input name="label" required maxlength="80" value="${h(row?.label ?? "")}" placeholder="Waiting for supplier"></label>
 ${row ? `<label>Availability<select name="active"><option value="yes">Active</option><option value="no" ${row.active ? "" : "selected"}>Retired</option></select></label>` : `<label>Lifecycle state<select name="state">${options(states, "pending")}</select></label>`}
 <div><button>Publish status</button></div></form>`;
}
export async function workflow() {
  const [rows, surveys] = await Promise.all([api(path), api("admin/surveys")]);
  $("#inbox").innerHTML =
    `<h1>Workflows</h1><p class="row" id="service-tools"><a href="/?calendar">Business calendar</a><a href="/?targets">Service targets</a></p><section class="panel spaced" id="schedule"></section><details class="panel spaced"><summary>Resolution surveys</summary>
 <form id="surveys">
 <p>Invite signed-in requesters to rate new resolutions in My requests. Turning surveys off ends outstanding invitations. Submitted feedback is kept.</p>
 <label class="row"><input type="checkbox" name="enabled" ${surveys.enabled ? "checked" : ""}>Offer resolution surveys</label>
 <label>Days to respond<input type="number" name="days" min="1" max="30" value="${surveys.days}" required></label>
 <button>Save survey settings</button><p id="survey-result" role="status"></p>
 </form></details><div id="forms"></div><h2>Ticket statuses</h2>
 <p class="hint spaced">Customers see Open, Pending, Resolved or Closed. Staff can choose a more specific label. The lifecycle state stays fixed. Retiring a label keeps earlier changes readable.</p>
 <details class="panel spaced"><summary>New status</summary>${editor()}</details>
 ${rows.map((r) => `<details class="panel spaced"><summary>${h(r.label)} · ${r.state} · v${r.version}${r.active ? "" : " · Retired"}</summary>${editor(r)}</details>`).join("")}`;
  const surveyKey = retryKey();
  bind($("#surveys"), async ({ enabled, days }) => {
    const input = {
      enabled: !!enabled,
      days: Number(days),
      revision: surveys.revision,
    };
    const result = await api("admin/surveys", "POST", input, surveyKey(input));
    surveys.revision = result.revision;
    $("#survey-result").textContent = result.enabled
      ? "Surveys enabled."
      : "Surveys off.";
  });
  await formEditor();
  schedule().catch(
    () => ($("#schedule").textContent = "Scheduled actions unavailable."),
  );
  for (const row of [null, ...rows]) {
    const key = retryKey();
    bind(
      $("#status-" + (row?.id ?? "new")),
      async ({ label, state, active }) => {
        const body = row
          ? {
              action: "update",
              id: row.id,
              version: row.version,
              label,
              active: active === "yes",
            }
          : { action: "create", label, state };
        await api(path, "POST", body, key(body));
        location.reload();
      },
    );
  }
}
