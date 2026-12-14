import { $, api, bind, retryKey, date, h } from "./common.js";
export async function alerts() {
  const path = "agent/alerts";
  const [current, deadlines] = await Promise.all([
    api(path),
    api("agent/deadline-alerts"),
  ]);
  const labels = {
    first: "First reply",
    next: "Next reply",
    resolution: "Resolution",
  };
  $("#inbox").innerHTML = `<div class="intake"><h1>My alerts</h1>
 <section class="panel"><h2>Group deadlines</h2>
 ${deadlines.length ? deadlines.map((d) => `<p><a href="/?ticket=${h(d.ticket_id)}">#${d.number} · ${labels[d.kind]}</a> · ${d.stage === "warning" ? "Warning" : "Escalation"}<br>Due ${date(d.due_at)}</p>`).join("") : "<p>No active alerts for you.</p>"}</section>
 <h2>Personal notifications</h2>
 <p>Get a local simulated notice with a link to the desk. Alerts exclude subjects and message text. Turning an alert off cancels its pending deliveries.</p>
 <form class="panel" id="alerts"><fieldset class="requirements"><legend>Notify me when</legend>
 <label><input type="checkbox" name="assignments" ${current.assignments ? "checked" : ""}>A ticket is assigned to me</label>
 <label><input type="checkbox" name="replies" ${current.replies ? "checked" : ""}>A customer replies to my ticket</label>
 </fieldset><div><button>Save alerts</button></div><p role="status" id="feedback"></p></form></div>`;
  const key = retryKey();
  bind($("#alerts"), async (values) => {
    const body = {
      assignments: !!values.assignments,
      replies: !!values.replies,
    };
    await api(path, "POST", body, key(body));
    $("#feedback").textContent = "Alert settings saved.";
  });
}
