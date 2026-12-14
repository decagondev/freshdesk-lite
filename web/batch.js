import { $, api, h, notice } from "./common.js";
export function batch(tickets) {
  if (
    !tickets.length ||
    !(
      document.body.dataset.role === "admin" ||
      document.body.dataset.scope === "lead"
    )
  )
    return;
  const panel = document.createElement("details");
  panel.className = "spaced";
  panel.innerHTML = `<summary>Bulk changes</summary>
 <p class="hint">Choose up to 25 tickets on this page. Previewing leaves them unchanged.</p>
 <form class="row"><label>Action<select name="action"><option value="tag">Add tag</option><option value="remove">Remove tag</option><option value="assign">Assign</option><option value="close">Close resolved tickets</option></select></label>
 <label>Tag name<input name="tag" maxlength="40" required></label>
 <label hidden>New owner<select name="owner" disabled><option value="">Unassigned</option></select></label>
 <button>Preview selected</button></form>
 <div tabindex="-1" aria-live="polite" class="spaced"></div>`;
  $("#feedback").before(panel);
  const form = panel.querySelector("form"),
    output = panel.querySelector("div");
  const { action, tag, owner } = form.elements;
  let token = 0;
  const reset = () => {
    token++;
    output.replaceChildren();
  };
  const inputs = [...document.querySelectorAll("article.ticket")].map(
    (article, i) => {
      const pick = document.createElement("input");
      pick.type = "checkbox";
      pick.hidden = true;
      pick.setAttribute("aria-label", "Select #" + tickets[i].number);
      pick.onchange = reset;
      article.firstElementChild.prepend(pick);
      return pick;
    },
  );
  panel.ontoggle = () => {
    for (const el of inputs) el.hidden = !panel.open;
  };
  form.oninput = reset;
  action.onchange = async () => {
    tag.disabled = tag.parentElement.hidden = !["tag", "remove"].includes(
      action.value,
    );
    owner.disabled = owner.parentElement.hidden = action.value !== "assign";
    if (!owner.disabled && owner.options.length === 1) {
      try {
        const { staff } = await api("agent/groups");
        for (const p of staff) owner.add(new Option(p.name, p.id));
      } catch (e) {
        notice(e.message);
      }
    }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    notice();
    reset();
    const current = token;
    const items = tickets
      .filter((_, i) => inputs[i].checked)
      .map(({ id, version }) => ({ id, version }));
    if (!items.length) return notice("Select at least one ticket.");
    const change =
      action.value === "assign"
        ? { assignee_id: owner.value || null }
        : action.value === "close"
          ? { status: "closed" }
          : {
              tags: {
                [action.value === "tag" ? "add" : "remove"]: [tag.value],
              },
            };
    try {
      const preview = await api("agent/batch/preview", "POST", {
        items,
        change,
      });
      if (token !== current) return;
      output.innerHTML = `<strong>${preview.counts.eligible} of ${items.length} eligible</strong><ol>${preview.rows.map((r) => `<li>${r.number ? "#" + r.number + " · " : ""}${h(r.reason)}</li>`).join("")}</ol>`;
      if (preview.review) {
        const apply = document.createElement("button");
        apply.textContent =
          "Apply " + preview.counts.eligible + " eligible changes";
        const key = crypto.randomUUID();
        output.append(apply);
        apply.onclick = async () => {
          notice();
          apply.disabled = true;
          form.inert = true;
          for (const el of inputs) el.disabled = true;
          try {
            const result = await api(
              "agent/batch/commit",
              "POST",
              preview.review,
              { "idempotency-key": key },
            );
            output.innerHTML = `<strong>${result.applied} of ${result.rows.length} applied</strong>
             <ol>${result.rows.map((r, i) => `<li>${r.number ? "#" + r.number : "Selection " + (i + 1)} · ${h(r.reason)}</li>`).join("")}</ol>
             <a href="${h(location.search || "/")}">Refresh queue</a>`;
            output.focus();
          } catch (err) {
            if (!err.status || err.status >= 500) {
              notice(
                "Some changes may have been saved. Retry to check each result.",
              );
              apply.textContent = "Retry reviewed changes";
              apply.disabled = false;
            } else {
              notice(err.message);
              form.inert = false;
              for (const el of inputs) el.disabled = false;
              reset();
            }
          }
        };
      }
      output.focus();
    } catch (err) {
      notice(err.message);
    }
  };
}
