import { api, bind, h, retryKey } from "./common.js";
export async function classificationSettings(host) {
  const { enabled } = await api("admin/classification");
  const key = retryKey();
  host.innerHTML = `<h2>Classification suggestions</h2><p>Use the latest public requester message to suggest a missing choice. Local simulation only. Staff must confirm each change.</p>
 <form><button>${enabled ? "Disable" : "Enable"} classification</button></form>`;
  bind(host.querySelector("form"), async () => {
    const body = { enabled: !enabled };
    await api("admin/classification", "POST", body, key(body));
    await classificationSettings(host);
  });
}
export function suggestChoice(host, t, path, apply) {
  const panel = document.createElement("section");
  panel.innerHTML = `<button type="button" class="secondary">Suggest classification</button><div role="status"></div>`;
  host.append(panel);
  const button = panel.querySelector("button"),
    status = panel.querySelector("div");
  const key = retryKey();
  button.onclick = async () => {
    button.disabled = true;
    status.textContent = "Checking public request…";
    try {
      const result = await api(path + "/classification", "POST", {
        action: "preview",
        version: t.version,
      });
      if (result.action !== "review") {
        status.textContent =
          result.reason === "restricted"
            ? "Restricted content. Choose the value manually."
            : "No clear match. Choose the value manually.";
        return;
      }
      status.innerHTML = `<p>Local suggestion · ${h(result.label)} → <strong>${h(result.value)}</strong></p>
 <p class="hint">${h(result.explanation)}</p>
 <button type="button">Confirm classification</button>`;
      status.querySelector("button").onclick = async () => {
        const data = {
          action: "confirm",
          version: t.version,
          id: result.id,
          field: result.field,
          choice: result.choice,
        };
        try {
          await apply(
            () => api(path + "/classification", "POST", data, key(data)),
            "Classification updated.",
          );
        } catch (e) {
          status.textContent = e.message;
        }
      };
    } catch (e) {
      status.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
}
