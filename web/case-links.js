import { api, bind, h, retryKey, status } from "./common.js";
export function caseLinks(root, path) {
  const panel = document.createElement("details");
  panel.innerHTML = `<summary>Related requests</summary>
 <p>Only staff who can see both tickets can review the link. Conversations stay separate.</p>
 <form><label>Other ticket number<input type="number" name="number" required min="1" max="2147483647"></label>
 <label>Reason for linking<input name="reason" required maxlength="240"></label>
 <button>Link request</button></form><p role="status"></p><div></div>`;
  root.append(panel);
  const list = panel.querySelector("div"),
    result = panel.querySelector('[role="status"]'),
    add = panel.querySelector("form");
  const url = path + "/links";
  let key = retryKey();
  let generation = 0;
  async function refresh(message = "") {
    const current = ++generation;
    list.replaceChildren();
    result.textContent = "Loading links…";
    try {
      const { links } = await api(url);
      if (current !== generation) return;
      result.textContent =
        message || (!links.length ? "No related requests." : "");
      for (const item of links) {
        const entry = document.createElement("article");
        entry.className = "spaced";
        entry.innerHTML = `<a href="/?ticket=${item.id}">#${item.number} · ${h(item.subject)}</a> ${status(item.status)}
 <p>${h(item.reason)}</p><details><summary>Remove link</summary><form>
 <label>Reason for removal<input name="reason" required maxlength="240"></label><button class="secondary">Remove relationship</button></form></details>`;
        const removeKey = retryKey();
        bind(entry.querySelector("form"), async ({ reason }) => {
          const body = {
            action: "unlink",
            reference: item.reference,
            number: item.number,
            reason,
          };
          await api(url, "POST", body, removeKey(body));
          await refresh("Link removed.");
        });
        list.append(entry);
      }
    } catch {
      if (current === generation)
        result.textContent = "Links unavailable. Reopen to retry.";
    }
  }
  panel.ontoggle = () => {
    if (panel.open) refresh();
  };
  bind(add, async ({ number, reason }) => {
    const body = { number: Number(number), reason, action: "link" };
    await api(url, "POST", body, key(body));
    key = retryKey();
    add.reset();
    await refresh("Link saved.");
  });
}
