import { $, api, date, h, notice, retryKey } from "./common.js";
export async function calls() {
  const scoped = document.body.dataset.scope !== "workspace";
  const root = $("#inbox"),
    [rows, review] = await Promise.all([
      api("agent/calls"),
      scoped ? [] : api("agent/voice"),
    ]);
  root.innerHTML = `<h1>Calls</h1><p>Staff only. A phone number never identifies a customer. ${scoped ? "Enter a confirmed reference for a ticket you can see." : "Leave the reference empty to open an unlinked request."}</p>
 <div class="thread spaced"><section class="panel"><h2>Log a call</h2>
 ${review.length ? `<label>Missed call to review<select id="provider"><option value="">Manual entry</option>${review.map((c) => `<option value="${h(c.provider_call)}">${h(c.provider_call)} · ${date(c.occurred_at)}</option>`).join("")}</select></label><p class="hint">Confirm only after checking the provider outcome. Enter a callback time. The call ID does not identify a customer.</p>` : ""}
 <form id="call-entry"><label>Outcome<select name="outcome"><option value="answered">Answered</option><option value="missed">Missed</option><option value="voicemail">Voicemail</option></select></label>
 <label>Ticket number${scoped ? "" : " (optional)"}<input ${scoped ? "required" : ""} type="number" min="1" max="2147483647" name="reference"></label>
 <label class="row"><input type="checkbox" name="confirmed">I verified the caller and they confirmed this ticket number</label>
 <label>Phone (optional)<input type="tel" name="phone" maxlength="32"></label>
 <label><span id="callback-label">Callback (optional, local time)</span><input type="datetime-local" name="callback"></label>
 <label>Private summary<textarea name="summary" rows="4" required maxlength="2000"></textarea></label>
 <button>Log call</button></form></section>
 <aside><h2>Callbacks and recent calls</h2>
 ${
   rows
     .map(
       (
         r,
       ) => `<article class="panel spaced"><a href="/?ticket=${r.ticket_id}">#${r.number} · ${h(r.outcome)}</a>
 <p>${r.confirmed ? "Confirmed reference" : "Unlinked caller"} · ${date(r.logged_at)}</p>
 ${r.provider_call ? `<p>Provider ${h(r.provider_call)} · ${h(r.provider_state)}${r.provider_state === "completed" && !r.completed_at ? " · Check before calling back." : ""}</p>` : ""}
 ${r.phone ? `<p>${h(r.phone)}</p>` : ""}
 ${r.callback_at ? `<p>Callback · ${date(r.callback_at)}</p>${r.completed_at ? "Completed" : `<button data-complete="${r.id}">Mark complete</button>`}` : ""}</article>`,
     )
     .join("") || "<p>No calls logged.</p>"
 }</aside></div>`;
  const form = $("#call-entry"),
    key = retryKey();
  const provider = $("#provider");
  if (provider)
    provider.onchange = () => {
      const selected = !!provider.value;
      if (selected) form.elements.outcome.value = "missed";
      form.elements.outcome.disabled = selected;
      form.elements.callback.required = selected;
      $("#callback-label").textContent = selected
        ? "Callback (required, local time)"
        : "Callback (optional, local time)";
      form.querySelector("button").textContent = selected
        ? "Confirm callback"
        : "Log call";
    };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.inert) return;
    const values = Object.fromEntries(new FormData(form));
    const body = {
      ...values,
      outcome: form.elements.outcome.value,
      phone: values.phone.trim() || null,
      reference: values.reference ? Number(values.reference) : null,
      confirmed: !!values.confirmed,
      callback: values.callback
        ? new Date(values.callback).toISOString()
        : null,
    };
    if (Boolean(body.reference) !== body.confirmed)
      return notice(
        "Use a verified ticket number and check the confirmation, or leave both blank.",
      );
    notice();
    form.inert = true;
    try {
      const payload = provider?.value
        ? { call: provider.value, accept: true, details: body }
        : body;
      if (provider) provider.disabled = true;
      const result = await api(
        provider?.value ? "agent/voice" : "agent/calls",
        "POST",
        payload,
        key(payload),
      );
      location.assign("/?ticket=" + result.ticket);
    } catch (err) {
      notice(err.message);
      form.inert = false;
      if (provider) provider.disabled = false;
    }
  };
  for (const button of root.querySelectorAll("[data-complete]")) {
    const retry = retryKey();
    button.onclick = async () => {
      const body = { id: button.dataset.complete };
      button.disabled = true;
      try {
        await api("agent/calls/complete", "POST", body, retry(body));
        button.replaceWith("Completed");
      } catch (err) {
        notice(err.message);
        button.disabled = false;
      }
    };
  }
}
