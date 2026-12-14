import { $, api, bind, h, date, retryKey } from "./common.js";
const path = "admin/schedule";
export async function schedule(feedback = "") {
  const data = await api(path);
  $("#schedule").innerHTML = `<h2>Scheduled actions</h2>
 <p>${data.paused ? "Paused" : "Ready"} · ${data.waiting} waiting · ${data.leased} leased · ${data.failed} failed</p>
 <p class="hint">Run the local worker to process due work. Pausing stops new effects. Already accepted work stays recorded.</p>
 <form id="schedule-control"><div class="row"><button>${data.paused ? "Resume" : "Pause"} scheduled actions</button><button type="button" class="secondary" id="schedule-refresh">Refresh actions</button></div></form>
 <details class="spaced"><summary>Test the worker</summary>
 <p>Queue a check one minute from now. It sends nothing and leaves the ticket unchanged.</p>
 <form id="schedule-test"><label>Test ticket number<input name="probe" type="number" min="1" required></label><button>Queue check</button></form></details>
 <p role="status" id="schedule-feedback">${h(feedback)}</p>
 ${(data.items ?? []).map((row) => `<p>#${row.number} · ${h(row.kind)} · ${h(row.state)} · ${row.attempts} attempts<br><small>Due ${date(row.due_at)} · Revision ${row.revision}</small></p>`).join("")}`;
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
