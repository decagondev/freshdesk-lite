import { api, bind, h, retryKey } from "./common.js";
export function syncPanel(root, t, path) {
  const { enabled, latest, comments, used } = t.sync;
  const section = document.createElement("section");
  root.append(section);
  const labels = { in_progress: "open", waiting: "pending", done: "resolved" };
  const target = labels[latest?.status];
  const mapped = Object.keys(labels).find((k) => labels[k] === t.status);
  const choices = [
    ...(comments ?? []).map((e) => ({
      id: e.id,
      text: e.comment,
      direction: "to_note",
      label: "Tracker comment",
    })),
    ...t.messages
      .filter((m) => m.visibility === "private" && !used.includes(m.id))
      .map((m) => ({
        id: m.id,
        text: m.body,
        direction: "to_tracker",
        label: "Private note",
      })),
  ];
  section.innerHTML = `<h3>Engineering sync</h3><form id="sync-toggle"><button class="secondary">${enabled ? "Pause" : "Enable"} sync</button></form>
 ${
   enabled
     ? `<p>Ticket · ${h(t.status)}. Tracker · ${h(latest?.status ?? "No status yet")}.</p>
 ${mapped && mapped !== latest?.status ? `<form id="push"><button>Set tracker to ${h(mapped)}</button></form>` : ""}
 ${latest?.origin === "tracker" && !latest.applied && target !== t.status ? `<form id="pull"><p>Changing the ticket runs its normal workflow, including any resolution notice.</p><button>Set ticket to ${h(target)}</button></form>` : ""}
 ${
   choices.length
     ? `<form id="comment-review"><label>Comment to review<select name="choice" required><option value="">Select a comment</option>
 ${choices.map((item, i) => `<option value="${i}">${item.label} · ${h(item.text.slice(0, 45))}</option>`).join("")}</select></label>
 <p id="selected-source"></p><label>Edited excerpt<textarea name="excerpt" maxlength="800" required></textarea></label>
 <p>Remove private details. No public reply will be sent.</p>
 <button>Preview excerpt</button></form>
 <form hidden id="share-excerpt"><h4></h4><p></p><button>Confirm excerpt</button></form>`
     : "<p>No comments available to review.</p>"
 }`
     : ""
 }`;
  const request = (body, key) =>
    api(path + "/tracker-sync", "POST", body, key(body));
  function submit(selector, action) {
    const key = retryKey();
    bind(section.querySelector(selector), async () => {
      await request({ version: t.version, ...action() }, key);
      location.reload();
    });
  }
  submit("#sync-toggle", () => ({ action: "toggle", enabled: !enabled }));
  if (!enabled) return;
  for (const action of ["push", "pull"])
    submit("#" + action, () => ({ action, sequence: latest?.sequence ?? 0 }));
  if (!choices.length) return;
  const form = section.querySelector("#comment-review"),
    confirm = section.querySelector("#share-excerpt");
  let review;
  form.oninput = () => {
    review = null;
    confirm.hidden = true;
  };
  form.elements.choice.onchange = () => {
    section.querySelector("#selected-source").textContent =
      choices[form.elements.choice.value]?.text ?? "";
    form.elements.excerpt.value = "";
  };
  bind(form, async ({ choice, excerpt }) => {
    const item = choices[choice];
    const result = await request(
      {
        version: t.version,
        action: "preview",
        selected: item.id,
        direction: item.direction,
        excerpt,
      },
      retryKey(),
    );
    review = result.id;
    confirm.querySelector("h4").textContent =
      item.direction === "to_note"
        ? "Add a private note"
        : "Share with " + t.tracker.key;
    confirm.querySelector("p").textContent = result.excerpt;
    confirm.hidden = false;
  });
  submit("#share-excerpt", () => ({ action: "share", review }));
}
