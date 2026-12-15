import { syncPanel } from "./tracker-sync.js";
import { $, api, bind, h, retryKey } from "./common.js";
export function tracker(t, path) {
  const item = t.tracker;
  if (!item && !t.tracker_enabled) return;
  const root = $("#tracker"),
    url = path + "/tracker";
  const available =
    t.tracker_enabled &&
    t.status !== "closed" &&
    (!item || ["absent", "denied"].includes(item.state));
  root.innerHTML = `<details class="spaced" ${item ? "open" : ""}><summary>Jira hand-off${item?.key ? " · " + h(item.key) : ""}</summary>
 ${item ? `<p>${h(item.summary)}</p><p>Tracker status · ${h(item.state)}</p>` : ""}
 ${!t.tracker_enabled ? "<p>Paused by an administrator.</p>" : item?.state === "uncertain" ? '<form id="check-tracker"><button>Check for existing issue</button></form>' : ""}
 ${
   available
     ? `<p>Simulation only. Leave out private details. Use a blank key to create an issue or enter ENG-1 to link the example. Linking does not edit the tracker.</p>
 <form id="tracker-review"><label>Existing issue key (optional)<input name="key" maxlength="14" placeholder="ENG-1"></label>
 <label>Tracker summary<input name="summary" maxlength="255" required></label>
 <button>Review hand-off</button></form>
 <form id="tracker-confirm" hidden><p></p><button>Confirm hand-off</button></form>`
     : ""
 }
 <p role="status"></p></details>`;
  const key = retryKey();
  const previewKey = retryKey();
  async function send(body) {
    const response = await api(url, "POST", body, key(body));
    tracker(
      {
        ...t,
        tracker: {
          state: response.state,
          summary:
            body.action === "check"
              ? item.summary
              : $("#tracker-review input[name=summary]").value,
        },
      },
      path,
    );
    $("#tracker [role=status]").textContent =
      "Run the local connector worker, then refresh.";
  }
  bind($("#check-tracker"), () => send({ action: "check" }));
  if (t.sync && t.status !== "closed") syncPanel(root, t, path);
  if (!available) return;
  const form = $("#tracker-review"),
    confirm = $("#tracker-confirm");
  let current;
  form.oninput = () => {
    confirm.hidden = true;
    current = null;
  };
  bind(form, async ({ key: existing, summary }) => {
    const body = {
      action: "preview",
      key: existing.trim().toUpperCase() || null,
      summary,
    };
    const preview = await api(url, "POST", body, previewKey(body));
    current = preview.id;
    confirm.querySelector("p").textContent =
      (preview.key ? "Link " + preview.key : "Create in ENG") +
      " · " +
      preview.summary;
    confirm.hidden = false;
  });
  bind(confirm, async () => {
    if (current) await send({ action: "confirm", review: current });
  });
}
