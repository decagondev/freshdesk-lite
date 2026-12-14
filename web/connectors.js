import { $, api, h, notice, retryKey, date } from "./common.js";
export async function connectors() {
  const path = "admin/connectors";
  const root = $("#inbox");
  const { destinations, jobs } = await api(path);
  const button = (destination, action, text, id = "") =>
    `<button data-dest="${h(destination)}" data-action="${action}" data-event="${id}">${text}</button>`;
  root.innerHTML = `<div class="line"><h1>Connectors</h1><a href="/?connectors">Refresh</a></div>
 <p>Local simulation only. Ticket creation sends a signed reference, event ID and timestamp. Pausing holds queued work and skips new tickets. Removing cancels pending work. A delivery already in flight may arrive.</p>
 <p class="hint">Run <code>npm run connectors</code> locally to process due deliveries, then refresh.</p>
 ${destinations
   .map(
     ({
       destination: d,
       state: s,
     }) => `<section class="panel spaced"><div class="line"><h2>${h(d)}</h2><span>${s === "removed" ? "Off" : h(s)}</span></div>
 <div class="row">${s === "active" ? button(d, "pause", "Pause") : button(d, "enable", s === "paused" ? "Resume" : "Enable")}${s === "removed" ? "" : button(d, "remove", "Remove")}</div></section>`,
   )
   .join("")}
 <h2>Delivery review and recent history</h2><p class="hint">Up to 100 events, review first. Replaying keeps the original event ID.</p>
 ${
   jobs
     .map(
       (
         j,
       ) => `<article class="panel spaced"><strong>${h(j.destination)} · #${j.reference} · ${h(j.state)}</strong>
 <p>${date(j.occurred_at)} · Attempts ${j.attempts} · Replays ${j.replays} · ${h(j.outcome ?? "Waiting")}</p>
 <small>${h(j.event_id)}</small>
 ${j.state === "review" && destinations.some((d) => d.destination === j.destination && d.state === "active") ? button(j.destination, "replay", "Replay", j.event_id) : ""}</article>`,
     )
     .join("") || "<p>No deliveries yet.</p>"
 }`;
  const key = retryKey();
  root.onclick = async (e) => {
    const button = e.target.closest("[data-action]");
    if (!button || root.inert) return;
    const { dest: destination, action, event } = button.dataset;
    if (
      action === "remove" &&
      !confirm("Cancel pending deliveries for " + destination + "?")
    )
      return;
    const body = { destination, action, ...(event ? { event_id: event } : {}) };
    root.inert = true;
    notice();
    try {
      await api(path, "POST", body, key(body));
      await connectors();
    } catch (err) {
      notice(err.message);
    } finally {
      root.inert = false;
    }
  };
}
