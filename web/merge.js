import { api, bind, h, date, retryKey } from "./common.js";
function side(title, t) {
  return `<section class="spaced"><h3>${title} · #${t.number} · v${t.version}</h3>
 <p>${h(t.subject)} · ${h(t.source)} · ${h(t.status)}</p>
 <p>Requester · ${h(t.requester)} (${h(t.address)})<br>Other participants · ${h(t.copies.join(", ") || "None")}</p>
 <p>${h(t.company || "No company")} · ${h(t.team || "No group")} · ${h(t.owner || "Unassigned")}</p>
 <p>Files · ${t.shared_files} shared · ${t.private_files} staff only</p>
 <p>Timers · ${t.timers.map((x) => h(x.kind) + " · " + h(x.state) + (x.due_at ? " · " + date(x.due_at) : "")).join("<br>") || "None"}</p>
 <p>Outstanding · ${t.deliveries.map((x) => x.total + " " + h(x.channel) + " · " + h(x.state)).join("<br>") || "None"}</p></section>`;
}
export function mergePanel(root, t, path) {
  if (t.status === "closed") return;
  const panel = document.createElement("details");
  panel.innerHTML = `<summary>Review a duplicate</summary>
 <p>Review this ticket as the duplicate. The other ticket would receive future replies. Messages and files would stay on their original tickets.</p>
 <form><label>Ticket number to keep<input name="number" type="number" required min="1" max="2147483647"></label><button>Preview merge</button></form>
 <div role="status"></div>`;
  root.append(panel);
  const form = panel.querySelector("form"),
    result = panel.querySelector("div");
  form.oninput = () => result.replaceChildren();
  bind(form, async ({ number }) => {
    result.replaceChildren();
    const preview = await api(path + "/merge-preview", "POST", {
      number: Number(number),
      version: t.version,
    });
    result.innerHTML =
      side("Keep", preview.survivor) +
      side("Duplicate", preview.duplicate) +
      (preview.blockers.length
        ? `<h3>Merge blocked</h3><ul>${preview.blockers.map((b) => `<li>${h(b)}</li>`).join("")}</ul>`
        : "<p>Ready for supervisor review.</p>") +
      "<p>Preview only. Nothing has changed.</p>";
    if (
      preview.blockers.length ||
      !(
        document.body.dataset.role === "admin" ||
        document.body.dataset.scope === "lead"
      )
    )
      return;
    const confirm = document.createElement("form");
    confirm.innerHTML = `<p>Archive #${t.number}. Its pending timers and surveys will end. Its history stays separate. Future requester replies route to #${preview.survivor.number}.</p>
    <label>Reason for merging<input name="reason" required maxlength="240"></label>
    <label class="row"><input type="checkbox" required>I reviewed both tickets and their audiences</label>
    <button>Merge into #${preview.survivor.number}</button>`;
    result.append(confirm);
    const key = retryKey();
    bind(confirm, async ({ reason }) => {
      const body = {
        number: preview.survivor.number,
        version: t.version,
        other_version: preview.survivor.version,
        fingerprint: preview.fingerprint,
        reason,
      };
      const saved = await api(path + "/merge", "POST", body, key(body));
      location.assign("/?ticket=" + saved.survivor);
    });
  });
}
