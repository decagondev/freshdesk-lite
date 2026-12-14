import { $, api, bind, h, retryKey } from "./common.js";

export async function subscriptions(feedback = "") {
  const path = "admin/subscriptions";
  const data = await api(path);
  const root = $("#inbox");
  const options = (list) =>
    list.map((k) => `<option>${h(k)}</option>`).join("");
  root.innerHTML = `<section class="intake">
 <div class="line"><a href="/?connectors">← Connectors</a><a href="/?subscriptions">Refresh history</a></div>
 <h1>Change subscriptions</h1><p>Send record references to a simulated local receiver. Each subscription starts with available history. Run <code>npm run connectors</code> locally and refresh to see delivery.</p>
 <p role="status" tabindex="-1" id="feedback">${h(feedback)}</p>
 ${
   data.clients.length
     ? `<details class="panel"><summary>New subscription</summary><form id="create">
 <label>Service reader<select name="client_id">${data.clients.map((c) => `<option value="${c.id}">${h(c.label)} · ${h(c.team ?? "Whole workspace")}</option>`).join("")}</select></label>
 <label>Record type<select name="kind"></select></label>
 <label>Simulated receiver<select name="destination">${options(data.destinations)}</select></label>
 <button>Subscribe</button></form></details>`
     : '<p>Issue a <a href="/?clients">service identity</a> with read access to start.</p>'
 }
 <section id="streams"></section><p class="hint">Up to 100 deliveries across subscriptions, with review items first. Reconcile checks the local receipt before queuing a retry. Replay sends the same event ID again.</p></section>`;
  function submit(form, change) {
    const key = retryKey();
    bind(form, async (values) => {
      const input = change(values);
      const result = await api(path, "POST", input, key(input));
      await subscriptions("Subscription update · " + result.state);
    });
  }
  if (data.clients.length) {
    const choose = () => {
      const scoped = data.clients.find(
        (c) => c.id === $("#create [name=client_id]").value,
      ).group_id;
      $("#create [name=kind]").innerHTML = options(
        data.kinds.filter(
          (k) => !scoped || !["users", "contacts", "companies"].includes(k),
        ),
      );
    };
    $("#create [name=client_id]").onchange = choose;
    choose();
    submit($("#create"), (values) => ({ action: "subscribe", ...values }));
  }
  for (const s of data.subscriptions) {
    const card = document.createElement("article");
    card.className = "panel spaced";
    card.innerHTML = `<h2>${h(s.label)} · ${h(s.kind)}</h2>
 <p>${h(s.destination)} · ${h(s.state)}${s.eligible ? "" : " · reader unavailable"}<br>Signing key v${s.key_version} · Scanned through ${s.checkpoint}</p>`;
    $("#streams").append(card);
    function action(parent, label, action, event_id) {
      const form = document.createElement("form");
      form.innerHTML = `<button class="secondary">${label}</button>`;
      parent.append(form);
      submit(form, () => ({ id: s.id, version: s.version, action, event_id }));
    }
    if (s.state !== "removed") {
      const controls = document.createElement("details");
      controls.innerHTML =
        "<summary>Manage subscription</summary><p>Pausing preserves pending events. Removal cancels them permanently. Rotating changes the signing key for the next attempt.</p>";
      card.append(controls);
      if (s.state === "active") action(controls, "Pause subscription", "pause");
      else if (s.eligible) action(controls, "Resume subscription", "resume");
      if (s.eligible) action(controls, "Rotate signing key", "rotate");
      action(controls, "Remove subscription", "remove");
    }
    const jobs = data.deliveries.filter((j) => j.subscription_id === s.id);
    if (!jobs.length) continue;
    const history = document.createElement("details");
    history.innerHTML = `<summary>Delivery history (${jobs.length})</summary>`;
    card.append(history);
    for (const j of jobs) {
      const item = document.createElement("div");
      item.innerHTML = `<p>Change ${j.change_id} · ${h(j.action)} · ${h(j.state)}<br>${h(j.event_id)}<br>Attempts ${j.attempts} · Replays ${j.replays} · ${h(j.outcome ?? "Awaiting dispatch")}</p>`;
      history.append(item);
      if (s.eligible && s.state === "active") {
        if (["queued", "review"].includes(j.state))
          action(item, "Reconcile", "reconcile", j.event_id);
        if (["delivered", "review"].includes(j.state))
          action(item, "Replay event", "replay", j.event_id);
      }
    }
  }
  if (feedback) $("#feedback").focus();
}
