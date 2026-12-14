import { $, api, bind, h, date, retryKey } from "./common.js";
const path = "admin/schedule";
export async function schedule(feedback = "") {
  const [data, rules] = await Promise.all([api(path), api(path + "/rules")]);
  $("#schedule").innerHTML = `<h2>Scheduled actions</h2>
 <p>${data.paused ? "Paused" : "Ready"} · ${data.waiting} waiting · ${data.leased} leased · ${data.failed} failed</p>
 <p class="hint">Run the local worker to process due work. Pausing stops new effects. Already accepted work stays recorded.</p>
 <form id="schedule-control"><div class="row"><button>${data.paused ? "Resume" : "Pause"} scheduled actions</button><button type="button" class="secondary" id="schedule-refresh">Refresh actions</button></div></form>
 <details class="spaced"><summary>Waiting and resolution rules</summary>
 <p>Hours include nights and weekends. Rules apply to new status changes. Any later change to the ticket cancels the pending action. Saving replaces the earlier revision for that rule.</p>
 ${rules
   .map(
     (
       r,
     ) => `<form id="rule-${r.kind}" class="panel spaced"><h3>${r.kind === "remind" ? "Waiting reminder" : "Automatic closure"}</h3>
 <p>${r.kind === "remind" ? "Show Follow-up due in the staff inbox for pending requests. No email is sent." : "Close resolved requests after the interval if all required fields are complete."} Revision ${r.revision}.</p>
 <label>${r.kind === "remind" ? "Reminder" : "Closure"} setting<select name="state"><option value="off">Off</option><option value="on" ${r.enabled ? "selected" : ""}>On</option></select></label>
 <label>Elapsed hours<input name="hours" type="number" min="1" max="2160" value="${r.hours}" required></label>
 <div class="row"><button type="button" class="secondary" data-preview>Preview from now</button><button>Save rule</button></div>
 <p class="hint" data-due></p></form>`,
   )
   .join("")}</details>
 <details class="spaced"><summary>Test the worker</summary>
 <p>Queue a check one minute from now. It sends nothing and leaves the ticket unchanged.</p>
 <form id="schedule-test"><label>Test ticket number<input name="probe" type="number" min="1" required></label><button>Queue check</button></form></details>
 <p role="status" id="schedule-feedback">${h(feedback)}</p>
 ${(data.items ?? []).map((row) => `<p>#${row.number} · ${h(row.kind)} · ${h(row.state)} · ${row.attempts} attempts<br><small>Due ${date(row.due_at)} · Revision ${row.revision}</small></p>`).join("")}`;
  for (const r of rules) {
    const form = $("#rule-" + r.kind);
    const output = form.querySelector("[data-due]");
    form.oninput = () => (output.textContent = "");
    form.querySelector("[data-preview]").onclick = async () => {
      if (!form.reportValidity()) return;
      const hours = Number(form.elements.hours.value);
      try {
        const { due } = await api(path + "/rules/preview", "POST", {
          hours,
          from: new Date().toISOString(),
        });
        if (hours === Number(form.elements.hours.value))
          output.textContent =
            "Due " + date(due) + " (" + hours + " elapsed hours)";
      } catch {
        output.textContent = "Unable to preview this interval.";
      }
    };
    const key = retryKey();
    bind(form, async (v) => {
      const input = {
        kind: r.kind,
        revision: r.revision,
        enabled: v.state === "on",
        hours: Number(v.hours),
      };
      await api(path + "/rules", "POST", input, key(input));
      await schedule("Rule saved. Existing jobs keep their original revision.");
    });
  }
  $("#schedule-refresh").onclick = () =>
    schedule().catch(
      () => ($("#schedule-feedback").textContent = "Refresh failed."),
    );
  for (const name of ["schedule-control", "schedule-test"]) {
    const key = retryKey();
    bind($("#" + name), async (v) => {
      const body = v.probe
        ? { probe: Number(v.probe) }
        : { paused: !data.paused };
      await api(path, "POST", body, key(body));
      await schedule(v.probe ? "Check queued." : "Worker setting saved.");
    });
  }
}
