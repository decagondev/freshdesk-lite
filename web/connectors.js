import { presenceSettings } from "./presence.js";
import { presetSettings } from "./presets.js";
import { classificationSettings } from "./classify.js";
import { configureRatings } from "./ratings.js";
import { $, api, h, notice, retryKey, date } from "./common.js";
export async function connectors() {
  const path = "admin/connectors";
  const root = $("#inbox");
  const { destinations, jobs, channels, slack, repository, github, jira } =
    await api(path);
  const button = (destination, action, text, id = "") =>
    `<button data-dest="${h(destination)}" data-action="${action}" data-event="${id}">${text}</button>`;
  root.innerHTML = `<div class="line"><h1>Connectors</h1><a href="/?subscriptions">Change subscriptions</a><a href="/?clients">Service identities</a><a href="/?connectors">Refresh</a></div>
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
 <section class="panel spaced"><h2>Slack · urgent alerts</h2>
 <p>One reference, urgent priority and a staff link when a ticket becomes urgent. Switching or turning off cancels pending alerts. A timeout waits for review.</p>
 <label>Slack channel<select id="slack"><option value="">Off</option>${channels.map((c) => `<option ${slack === c ? "selected" : ""}>${h(c)}</option>`).join("")}</select></label>
 ${button("slack-urgent", "slack", "Save channel")}<p class="hint">${slack ? "Sending locally to " + h(slack) : "Alerts off"}</p></section>
 <section class="panel spaced"><h2>GitHub · engineering issues</h2><p>Staff can review a summary and queue a simulated issue for ${h(repository)}. No ticket text is copied automatically.</p>
 ${button("github", "github", github ? "Disable GitHub" : "Enable GitHub")}</section>
 <section class="panel spaced"><h2>Jira · simulated engineering tracker</h2>
 <p>Link ENG-1 or create an issue from a reviewed summary. Existing GitHub links stay separate.</p>
 ${button("jira", "jira", jira ? "Disable Jira" : "Enable Jira")}</section>
 <section class="panel spaced" id="presence-settings"></section>
 <section class="panel spaced" id="preset-settings"></section>
 <section class="panel spaced" id="classification-settings"></section>
 <section class="panel spaced" id="rating-settings"></section>
 <h2>Delivery review and recent history</h2><p class="hint">Up to 100 events, review first. Replaying keeps the original event ID.</p>
 ${
   jobs
     .map(
       (
         j,
       ) => `<article class="panel spaced"><strong>${h(j.destination)} · #${j.reference} · ${h(j.state)}</strong>
 <p>${date(j.occurred_at)} · Attempts ${j.attempts} · Replays ${j.replays} · ${h(j.outcome ?? "Waiting")}</p>
 <small>${h(j.event_id)}</small>
 ${j.channel ? `<p>${h(j.channel)} · urgent${j.outcome === "rejected" ? " · Configuration error. Check the selected channel." : ""}</p>` : ""}
 ${j.state === "review" && j.channel && j.channel === slack ? button(j.destination, "reconcile", "Check receipt and retry if absent", j.event_id) : ""}
 ${j.state === "review" && destinations.some((d) => d.destination === j.destination && d.state === "active") ? button(j.destination, "replay", "Replay", j.event_id) : ""}</article>`,
     )
     .join("") || "<p>No deliveries yet.</p>"
 }`;
  await configureRatings($("#rating-settings"));
  await classificationSettings($("#classification-settings"));
  await presetSettings($("#preset-settings"));
  await presenceSettings($("#presence-settings"));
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
    const body = {
      destination,
      action,
      ...(action === "jira" ? { enabled: !jira } : {}),
      ...(action === "github" ? { enabled: !github } : {}),
      ...(action === "slack" ? { channel: $("#slack").value || null } : {}),
      ...(event ? { event_id: event } : {}),
    };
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
