import { $, api, date, h, notice, retryKey } from "./common.js";
export function escalation(ticket, path) {
  const root = $("#escalation");
  const item = ticket.escalation;
  const state = item?.state;
  root.innerHTML = "";
  if (!ticket.engineering && !item) return;
  const labels = {
    queued: "Queued · run the local connector worker and refresh.",
    sending: "Waiting for the simulated repository.",
    uncertain: "Delivery uncertain. Check the repository before trying again.",
    denied:
      "Installation or staff access denied. Review access with an administrator.",
    absent: "No issue found. Review a new summary to try again.",
    linked: "Issue created.",
  };
  if (item)
    root.innerHTML = `<p class="event">Engineering · ${date(item.at)}<br>${h(labels[state])}
 ${item.url ? `<a href="${h(item.url)}" target="_blank" rel="noopener">Open simulated issue #${h(item.url.split("/").pop())}</a>` : ""}</p>`;
  if (state === "uncertain")
    root.insertAdjacentHTML(
      "beforeend",
      '<button type="button" id="check-issue">Check simulated repository</button>',
    );
  else if (
    ticket.engineering &&
    ticket.status !== "closed" &&
    (!item || ["absent", "denied"].includes(state))
  )
    root.insertAdjacentHTML(
      "beforeend",
      `<details class="spaced"><summary>Escalate to GitHub</summary>
 <p>Local simulation. Write a short technical summary. Leave out customer details, credentials and private notes.</p>
 <form><label>Engineering summary<textarea required maxlength="800" rows="4"></textarea></label><button>Preview issue</button></form>
 <section hidden><h3></h3><p class="preview"></p><button type="button">Confirm issue</button></section></details>`,
    );
  else return;
  let preview;
  const key = retryKey();
  const send = async (body) => {
    if (root.inert) return;
    root.inert = true;
    notice();
    try {
      const result = await api(path + "/escalation", "POST", body, key(body));
      if (!root.isConnected) return;
      if (body.action === "preview") {
        preview = result.id;
        const box = root.querySelector("section");
        box.hidden = false;
        box.querySelector("h3").textContent =
          "Simulated issue · " + result.repository;
        box.querySelector("p").textContent = result.summary;
      } else {
        const ticket = await api(path);
        if (root.isConnected) escalation(ticket, path);
      }
    } catch (err) {
      notice(err.message);
    } finally {
      root.inert = false;
    }
  };
  if (state === "uncertain") {
    $("#check-issue").onclick = () => send({ action: "reconcile" });
    return;
  }
  const form = root.querySelector("form"),
    summary = form.querySelector("textarea");
  summary.oninput = () => {
    preview = null;
    root.querySelector("section").hidden = true;
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    send({ action: "preview", summary: summary.value });
  };
  root.querySelector(":scope section button").onclick = () => {
    if (preview) send({ action: "confirm", preview });
  };
}
