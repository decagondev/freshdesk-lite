import { $, api, bind, h, retryKey, date } from "./common.js";
import { mailboxes } from "./mailboxes.js";
function item(row) {
  const eligible = row.sender && row.reason === "uncertain_thread";
  return `<article class="panel review">
 <span class="eyebrow">${h(row.reason.replaceAll("_", " "))} · ${date(row.received_at)}</span>
 <p class="hint">Receiving mailbox · ${h(row.mailbox)}</p>
 ${row.reason === "sender_burst" ? "<p>The sender reached 12 messages in one minute for this mailbox. New mail resumes as the window clears. Check this message separately.</p>" : ""}
 <h2>${h(row.subject || "Message unavailable")}</h2>
 <strong>${h(row.sender || "Sender unverified")}</strong><p>${h(row.body || "Content held outside the queue.")}</p>
 ${eligible ? "" : "<p>Do not release this message. Verify the sender or content separately before dismissing.</p>"}
 <form data-item="${row.id}">
 <label>Decision<select name="action" required><option value="">Choose…</option>
 ${eligible ? '<option value="new">Create new ticket</option><option value="match">Confirm ticket number</option>' : ""}
 <option value="dismiss">Dismiss</option></select></label>
 <label hidden>Ticket number<input name="reference" type="number" min="1"></label>
 <label>Reason for review<input name="reason" maxlength="300" required></label>
 <div><button>Record decision</button></div>
 </form></article>`;
}
export async function mail(feedback = "") {
  const [info, updates, boxes, teams] = await Promise.all([
    api("admin/mail"),
    api("admin/notifications"),
    api("admin/mailboxes"),
    api("agent/groups"),
  ]);
  const measures = [
    ["Held", info.held],
    ["Oldest queued", info.age + " s"],
    ["Outstanding failed attempts", info.failures],
    ["Uncertain", info.uncertain],
    ["Suppressed", info.suppressed],
  ];
  $("#inbox").innerHTML = `<div class="intake">
 <span class="eyebrow">Local simulation</span><h1>Mail operations</h1>
 <div class="panel"><div class="line">${measures.map(([label, value]) => `<div><span class="hint">${label}</span><h2>${value}</h2></div>`).join("")}</div>
 <p>Pausing stops the next dispatch. Disabling the inbound route asks the simulator to retry. Previously accepted work is retained.</p>
 <div class="row"><form id="paused"><button>${info.paused ? "Resume sending" : "Pause sending"}</button></form>
 <form id="routing"><button class="secondary">${info.routing ? "Disable inbound route" : "Enable inbound route"}</button></form>
 <a href="/?mail">Refresh</a></div></div>
 <section class="panel spaced"><h2>Customer updates</h2>
 <p>Local simulation only. Send receipt, reply and resolution notices. Existing email replies count once. Disabling cancels queued customer notices.</p>
 <p>Notifications · ${updates.queued} queued · ${updates.accepted} accepted</p>
 <div class="row"><form id="updates"><button>${updates.enabled ? "Disable" : "Enable"} customer updates</button></form>
 <form id="dispatch-notices"><button class="secondary">Process notifications</button></form></div></section>
 <p id="feedback" role="status" tabindex="-1">${h(feedback)}</p>
 <section id="mailboxes" class="panel spaced"></section>
 <h2>Review queue</h2><p>Oldest 25 first. Decisions do not send replies. Matching requires the same verified address and mailbox.</p>
 ${info.items.map(item).join("") || "<p>No messages waiting for review.</p>"}
 </div>`;
  mailboxes(mail, boxes, teams);
  if (feedback) $("#feedback").focus();
  for (const [name, body] of [
    ["updates", { enabled: !updates.enabled }],
    ["dispatch-notices", { dispatch: true }],
  ]) {
    const key = retryKey();
    bind($("#" + name), async () => {
      const result = await api("admin/notifications", "POST", body, key(body));
      await mail(
        "processed" in result
          ? "Processed " + result.processed + " local notifications."
          : "Notification settings updated.",
      );
    });
  }
  for (const setting of ["paused", "routing"]) {
    const key = retryKey();
    bind($("#" + setting), async () => {
      const payload = { setting, enabled: !info[setting] };
      await api("admin/mail/control", "POST", payload, key(payload));
      await mail("Controls updated.");
    });
  }
  for (const form of document.querySelectorAll("[data-item]")) {
    const key = retryKey();
    const reference = form.elements.namedItem("reference");
    form.elements.namedItem("action").onchange = (e) => {
      reference.required = e.target.value === "match";
      reference.closest("label").hidden = !reference.required;
    };
    bind(form, async (values) => {
      if (values.action === "match")
        values.reference = Number(values.reference);
      else delete values.reference;
      const result = await api(
        "admin/mail/" + form.dataset.item + "/review",
        "POST",
        values,
        key(values),
      );
      await mail(
        result.ticketId
          ? "Ticket updated. No email sent."
          : "Message dismissed.",
      );
    });
  }
}
