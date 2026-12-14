import { $, api, bind, date, h, retryKey } from "./common.js";

export function proposals(ticket, path, review) {
  const root = $("#proposals");
  if (!ticket.proposals?.length) return;
  root.innerHTML = `<h2>Integration proposals</h2><p class="hint">Only approve text you have reviewed. A reply goes to the original requester without copies or attachments. Changing this ticket cancels pending proposals.</p>`;
  for (const { id, label, created_at, body, audience } of ticket.proposals) {
    const item = document.createElement("details");
    item.innerHTML = `<summary>Review reply from ${h(label)} · ${date(created_at)}</summary>
 <p>${audience.source === "email" ? "Simulated email from " + h(audience.from) : "Portal reply"}<br>To · ${h(audience.to)}</p>
 <blockquote>${h(body)}</blockquote>
 <div class="row"><form><button>Approve public reply</button></form><form><button class="secondary">Decline proposal</button></form></div>`;
    root.append(item);
    const [yes, no] = item.querySelectorAll("form");
    for (const [form, action] of [
      [yes, "approve"],
      [no, "decline"],
    ]) {
      const payload = { id, body, audience, action };
      const key = retryKey();
      bind(form, () =>
        review(() =>
          api(path + "/proposals", "POST", payload, {
            "If-Match": '"' + ticket.version + '"',
            ...key(payload),
          }),
        ),
      );
    }
  }
}
