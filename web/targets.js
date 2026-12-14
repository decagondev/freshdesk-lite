import { $, api, bind, h, retryKey } from "./common.js";
import { companyOptions } from "./companies.js";
import { priorities, options } from "./inbox.js";
const path = "admin/targets";
function amounts(values) {
  return [
    ["first", "First reply"],
    ["next", "Next reply"],
    ["resolution", "Resolution"],
  ]
    .map(
      ([key, title]) =>
        `<label>${title} (min)<input type="number" min="1" max="43200" required data-unit="${key}" value="${values[key]}"></label>`,
    )
    .join("");
}
function values(root) {
  return Object.fromEntries(
    Array.from(root.querySelectorAll("input[data-unit]"), (i) => [
      i.dataset.unit,
      Number(i.value),
    ]),
  );
}
function clear() {
  $("#selection").replaceChildren();
  $("#target-submit").textContent = "Preview selection";
}
const reasons = {
  company_priority: "Company and priority",
  company: "Company",
  priority: "Priority",
  default: "Workspace default",
  calendar_off: "Calendar off",
  disabled: "Targets off",
};
export async function targets(feedback = "") {
  const [
    { policy, calendar_revision, available },
    companies,
    statuses,
    alerts,
  ] = await Promise.all([
    api(path),
    api("agent/companies"),
    api("admin/statuses"),
    api("admin/deadline-alerts"),
  ]);
  $("#inbox").innerHTML = `<section class="intake">
 <a href="/?workflow">← Workflows</a><h1>Service targets</h1>
 <p id="target-feedback" role="status" tabindex="-1">${h(feedback)} ${policy.enabled && available ? "Enabled" : "Off"} · Revision ${policy.revision}</p>
 <p><a href="/?calendar">Business calendar</a> · ${available ? "Revision " + calendar_revision : "Off · enable before publishing active targets"}</p>
 <p>All targets use working minutes. The most specific active rule wins. Company and priority come first, then company, then priority, then the workspace default.</p>
 <form class="panel" id="target-editor">
 <label class="row"><input type="checkbox" name="enabled" ${policy.enabled ? "checked" : ""}>Enable service targets</label>
 <h2>Workspace default</h2>
 <div class="row" id="default-targets">${amounts(policy.defaults)}</div>
 <h2>Overrides</h2>
 <div id="overrides"></div>
 <button id="add-rule" type="button" class="secondary">Add override</button>
 <fieldset><legend>Pause resolution time</legend>
 <p>Choose each waiting status that stops resolution time. Replies keep their original deadlines. Selections apply to new resolution cycles.</p>
 ${[{ id: "pending", label: "Pending" }, ...statuses.filter((s) => s.active && s.state === "pending")].map((s) => `<label class="row"><input type="checkbox" data-pause="${s.id}" ${policy.pauses?.includes(s.id) ? "checked" : ""}>${h(s.label)}</label>`).join("")}
 </fieldset>
 <h2>Try a request</h2>
 <label>Sample company<select name="company">${companyOptions(companies, null)}</select></label>
 <label>Sample priority<select name="priority">${options(priorities, "normal")}</select></label>
 <div id="selection" aria-live="polite"></div>
 <button id="target-submit">Preview selection</button>
 </form>
 <form class="panel spaced" id="deadline-alerts">
 <h2>Group lead alerts</h2>
 <p>For active targets, notify one eligible lead in My alerts before the deadline and again when it arrives. No email is sent.</p>
 <label class="row"><input type="checkbox" name="active" ${alerts.enabled ? "checked" : ""}>Enable deadline alerts</label>
 <label>Minutes before deadline<input name="minutes" type="number" min="1" max="1440" required value="${alerts.minutes}"></label>
 <button>Save deadline alerts</button><p role="status" id="alert-feedback"></p>
 </form>
 <form class="panel spaced" id="stop-clocks">
 <h2>Stop service clocks</h2>
 <p>End the current measurement period and disable deadline alerts for this workspace. Tickets and historical evidence are kept. Restarting only measures new activity.</p>
 <label class="row"><input type="checkbox" name="confirm" required>End this measurement period</label>
 <button class="secondary">Stop clocks and alerts</button>
 </form></section>`;
  const stopKey = retryKey();
  bind($("#stop-clocks"), async () => {
    const body = { policy: policy.revision, alerts: alerts.revision };
    await api(path + "/stop", "POST", body, stopKey(body));
    await targets("Clocks and alerts stopped.");
  });
  const alertKey = retryKey();
  bind($("#deadline-alerts"), async ({ active, minutes }) => {
    const body = {
      enabled: !!active,
      minutes: Number(minutes),
      revision: alerts.revision,
    };
    const saved = await api(
      "admin/deadline-alerts",
      "POST",
      body,
      alertKey(body),
    );
    alerts.revision = saved.revision;
    $("#alert-feedback").textContent = saved.enabled
      ? "Deadline alerts enabled."
      : "Deadline alerts off.";
  });
  if (feedback) $("#target-feedback").focus();
  function add(rule) {
    const item = document.createElement("section");
    item.className = "panel spaced";
    item.innerHTML = `<label class="row"><input type="checkbox" ${rule.enabled ? "checked" : ""}>Use this override</label>
 <label>Company<select data-company>${companyOptions(companies, rule.company_id).replace(">No company<", ">Any company<")}</select></label>
 <label>Priority<select data-priority><option value="">Any priority</option>${options(priorities, rule.priority)}</select></label>
 <div class="row">${amounts(rule.targets)}</div><button class="secondary" type="button">Remove override</button>`;
    $("#overrides").append(item);
    item.querySelector("button").onclick = () => {
      item.remove();
      clear();
    };
  }
  policy.overrides.forEach(add);
  $("#add-rule").onclick = () => {
    clear();
    add({
      enabled: true,
      company_id: null,
      priority: "urgent",
      targets: values($("#default-targets")),
    });
    $("#overrides").lastElementChild.querySelector("select").focus();
  };
  const form = $("#target-editor");
  form.oninput = clear;
  const key = retryKey();
  let reviewed;
  bind(form, async ({ enabled, company, priority }) => {
    const overrides = Array.from(
      document.querySelectorAll("#overrides section"),
      (row) => ({
        enabled: row.querySelector("input[type=checkbox]").checked,
        company_id: row.querySelector("[data-company]").value || null,
        priority: row.querySelector("[data-priority]").value || null,
        targets: values(row),
      }),
    );
    const payload = {
      calendar_revision,
      policy: {
        revision: policy.revision,
        enabled: Boolean(enabled),
        defaults: values($("#default-targets")),
        overrides,
        pauses: Array.from(
          form.querySelectorAll("[data-pause]:checked"),
          (i) => i.dataset.pause,
        ),
      },
    };
    const preview = {
      ...payload,
      sample: { company_id: company || null, priority },
    };
    const signature = JSON.stringify(preview);
    const selection = $("#selection");
    if (!selection.childElementCount || reviewed !== signature) {
      const result = await api(path + "/preview", "POST", preview);
      selection.innerHTML = `<h3>${h(reasons[result.reason])}</h3>
 ${
   result.targets
     ? `<p>First reply · ${result.targets.first} min<br>Next reply · ${result.targets.next} min<br>Resolution · ${result.targets.resolution} min</p>
 <p>Proposed policy v${result.policy_revision} · Calendar v${result.calendar_revision}</p>`
     : "<p>No new intervals will start.</p>"
 }`;
      if (result.reason !== "calendar_off") {
        reviewed = signature;
        $("#target-submit").textContent = "Publish targets";
      }
      return;
    }
    await api(path, "POST", payload, key(payload));
    await targets("Service targets saved.");
  });
}
