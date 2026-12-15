import { api, bind, h, date } from "./common.js";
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
  });
}
