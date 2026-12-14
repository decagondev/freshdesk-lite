import { $, api, date, h, notice, retryKey } from "./common.js";
export async function calls() {
  const root = $("#inbox"),
    rows = await api("agent/calls");
  root.innerHTML = `<h1>Calls</h1><p>Staff only. A phone number never identifies a customer. Leave the reference empty to open an unlinked request.</p>
 <div class="thread spaced"><section class="panel"><h2>Log a call</h2>
 <form id="call-entry"><label>Outcome<select name="outcome"><option value="answered">Answered</option><option value="missed">Missed</option><option value="voicemail">Voicemail</option></select></label>
 <label>Ticket number (optional)<input type="number" min="1" max="2147483647" name="reference"></label>
 <label class="row"><input type="checkbox" name="confirmed">I verified the caller and they confirmed this ticket number</label>
 <label>Phone (optional)<input type="tel" name="phone" maxlength="32"></label>
 <label>Callback (optional, local time)<input type="datetime-local" name="callback"></label>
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
 ${r.phone ? `<p>${h(r.phone)}</p>` : ""}
 ${r.callback_at ? `<p>Callback · ${date(r.callback_at)}</p>${r.completed_at ? "Completed" : `<button data-complete="${r.id}">Mark complete</button>`}` : ""}</article>`,
     )
     .join("") || "<p>No calls logged.</p>"
 }</aside></div>`;
  const form = $("#call-entry"),
    key = retryKey();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.inert) return;
    const values = Object.fromEntries(new FormData(form));
    const body = {
      ...values,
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
      const result = await api("agent/calls", "POST", body, key(body));
      location.assign("/?ticket=" + result.ticket);
    } catch (err) {
      notice(err.message);
      form.inert = false;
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
