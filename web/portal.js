import { $, api, bind, date, h, status, messages, retryKey } from "./common.js";

const link = (id) => "/?requests=" + id;
export async function portal() {
  const params = new URLSearchParams(location.search);
  const screen = $("#history");
  const id = params.get("requests");
  const before = params.get("before");
  if (!id) {
    const data = await api(
      "me/tickets" + (before ? "?before=" + encodeURIComponent(before) : ""),
    );
    screen.innerHTML = `<span class="eyebrow">Customer portal</span><h1>My requests</h1>
  <section class="panel">${
    data.tickets
      .map(
        (t) => `<a class="request" href="${link(t.id)}">
    <span><strong>${h(t.subject)}</strong><span class="hint">#${t.number} · ${date(t.created_at)}</span></span>${status(t.status)}</a>`,
      )
      .join("") || '<p>No requests here yet. <a href="/">Ask for help</a></p>'
  }
    <div class="line">${before ? '<p><a href="/?requests">Newest requests</a></p>' : ""}
    ${data.next ? `<p><a href="/?requests&before=${data.next}">Older requests →</a></p>` : ""}</div>
  </section>`;
    return;
  }
  if (!/^[0-9a-f-]{36}$/i.test(id))
    throw Object.assign(Error("Not found"), { status: 404 });
  const t = await api("me/tickets/" + id);
  const closed = t.status === "closed";
  const route = t.merges?.find((m) => m.survivor);
  screen.innerHTML = `<a href="/?requests">← My requests</a><section class="panel history">
  <div class="line"><span class="eyebrow">Request #${t.number}</span>${status(t.status)}</div>
  <h1>${h(t.subject)}</h1>
  ${t.follows_id ? `<p>Follow-up to <a href="${link(t.follows_id)}">your previous request</a></p>` : ""}
  ${t.form ? `<section class="spaced"><h2>${h(t.form.name)}</h2><dl>${(t.form.answers ?? []).map((a) => `<dt>${h(a.label)}</dt><dd>${h(typeof a.value === "boolean" ? (a.value ? "Yes" : "No") : a.value)}</dd>`).join("")}</dl></section>` : ""}
  ${(t.merges ?? []).map((m) => `<p>${m.survivor ? "Continue this conversation in" : "Earlier conversation"} <a href="/?requests=${m.id}">#${m.number}</a></p>`).join("")}
  ${messages(t.messages, t.activity)}
  <div id="survey"></div>
  <form id="reply">${route ? (route.closed ? "<p>The surviving request is closed. Your message will open a linked follow-up.</p>" : "<p>Your message will go to request #" + route.number + ".</p>") : closed ? "<p>This conversation is closed. Your message will open a linked request.</p>" : t.status === "open" ? "" : "<p>Sending a reply will reopen this request.</p>"}
  <label>${closed && (!route || route.closed) ? "Follow-up message" : "Your reply"}<textarea name="body" rows="4" required maxlength="10000"></textarea></label>
  <div><button>${closed && (!route || route.closed) ? "Open follow-up" : "Send reply"}</button></div></form></section>`;
  if (closed || t.status === "resolved") {
    invite(id).catch(
      () => ($("#survey").textContent = "Feedback unavailable."),
    );
  }
  const key = retryKey();
  bind($("#reply"), async (values) => {
    const result = await api(
      "me/tickets/" + id + "/replies",
      "POST",
      values,
      key(values),
    );
    location.assign(link(result.id));
  });
}
async function invite(id) {
  const { invitation } = await api("me/tickets/" + id + "/survey");
  if (!invitation) return;
  const box = $("#survey");
  box.innerHTML = `<form class="panel spaced" id="rating">
 <h2>How was your support?</h2>
 <p>Feedback is optional. Respond by ${date(invitation.expires_at)}. To ask for help, use the message form below.</p>
 <label>Support rating<select required name="score">
 <option value="">Choose a score</option>
 <option value="5">5 · Very satisfied</option>
 <option value="4">4 · Satisfied</option>
 <option value="3">3 · Neutral</option>
 <option value="2">2 · Dissatisfied</option>
 <option value="1">1 · Very dissatisfied</option></select></label>
 <label>Comment (optional)<textarea name="comment" maxlength="1000" rows="3"></textarea></label>
 <p class="hint">Supervisors can read your comment. Leave out private details. Ratings are final.</p>
 <div><button>Submit rating</button></div></form>`;
  const key = retryKey();
  bind($("#rating"), async ({ score, comment }) => {
    const payload = { score: Number(score), comment };
    await api("me/surveys/" + invitation.id, "POST", payload, key(payload));
    box.innerHTML =
      '<p role="status" tabindex="-1">Thank you for your feedback.</p>';
    box.firstElementChild.focus();
  });
}
