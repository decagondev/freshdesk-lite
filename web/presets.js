import { api, h, bind, retryKey, field } from "./common.js";
import { control, convert } from "./answers.js";
export async function presetSettings(host) {
  const { enabled } = await api("admin/presets");
  const key = retryKey();
  host.innerHTML = `<h2>Action presets</h2><p>Team leads can prepare reviewed changes and optional drafts. Applying a preset never sends a reply.</p>
 <form><button>${enabled ? "Disable" : "Enable"} presets</button></form>`;
  bind(host.querySelector("form"), async () => {
    const body = { enabled: !enabled };
    await api("admin/presets", "POST", body, key(body));
    await presetSettings(host);
  });
}
export async function presetPanel(host, t, path, apply) {
  const panel = document.createElement("details");
  host.append(panel);
  const url = path + "/presets";
  const key = retryKey();
  let list, manager;
  try {
    ({ list, manager } = await api(url));
  } catch {
    panel.remove();
    return;
  }
  if (!manager && !list.length) {
    panel.remove();
    return;
  }
  panel.innerHTML = `<summary>Action presets</summary>
 <p class="hint">For this group and request type. Applying updates the ticket without sending a reply, resolution notice, survey or urgent alert.</p>
 ${list.length ? `<form data-preview><label>Choose preset<select name="id">${list.map((p) => `<option value="${p.id}">${h(p.name)}</option>`).join("")}</select></label><button>Preview preset</button></form>` : ""}
 <div data-plan></div>
 ${manager ? "<div data-manage></div>" : ""}`;
  const preview = panel.querySelector("[data-preview]"),
    place = panel.querySelector("[data-plan]");
  if (preview) preview.onchange = () => place.replaceChildren();
  bind(preview, async ({ id }) => {
    place.replaceChildren();
    const { plan, review } = await api(url, "POST", {
      action: "preview",
      id,
      version: t.version,
    });
    const summary = [
      plan.priority && "Priority → " + plan.priority,
      plan.status && "Status → " + plan.status,
      plan.answer,
    ].filter(Boolean);
    place.innerHTML = `<h3>Review changes</h3><ul>${summary.map((x) => `<li>${h(x)}</li>`).join("")}</ul>
 ${plan.text ? `<p>Append to editable reply</p><p class="guide-preview">${h(plan.text)}</p>` : ""}
 <form data-apply><button>Apply preset</button></form>`;
    bind(place.querySelector("form"), async () => {
      const body = { action: "apply", ...review };
      await apply(
        () => api(url, "POST", body, key(body)),
        "Preset applied. Nothing sent.",
        plan.text,
      );
    });
  });
  if (!manager) return;
  const fields = (t.fields ?? []).filter(
    (f) =>
      f.active &&
      ["choice", "checkbox"].includes(f.kind) &&
      !t.fields.some((v) => v.parent_id === f.id),
  );
  const replies = (await api("agent/snippets")).filter(
    (r) => r.scope === "team",
  );
  const edit = panel.querySelector("[data-manage]");
  const options = (items) =>
    '<option value="">Keep current</option>' +
    items.map((i) => `<option>${h(i)}</option>`).join("");
  edit.innerHTML = `<h3>Create a preset</h3><form data-new>
 <label>Preset name<input name="name" maxlength="64" required></label>
 <label>Set priority<select name="priority">${options(["low", "normal", "high", "urgent"])}</select></label>
 <label>Set status<select name="status">${options(["open", "pending", "resolved"])}</select></label>
 <label>Optional field<select name="field"><option value="">None</option>${fields.map((f) => `<option value="${f.id}">${h(f.label)}</option>`).join("")}</select></label>
 <div data-choice></div>
 <label>Append team reply<select name="snippet"><option value="">None</option>${replies.map((r) => `<option value="${r.id}">${h(r.name)}</option>`).join("")}</select></label>
 <button>Save preset</button></form>
 ${list.length ? '<form data-archive><button class="secondary">Archive selected preset</button></form>' : ""}`;
  const form = edit.querySelector("[data-new]");
  field(form, "field").onchange = () => {
    const f = fields.find((f) => f.id === field(form, "field").value);
    form.querySelector("[data-choice]").innerHTML = f ? control(f, null) : "";
  };
  async function manage(data) {
    const body = { ...data, version: t.version };
    await api(url, "POST", body, key(body));
    panel.remove();
    await presetPanel(host, t, path, apply);
    const next = host.querySelector("details[data-presets]");
    if (next) next.open = true;
  }
  panel.dataset.presets = "";
  bind(form, async (values) => {
    const actions = {};
    for (const k of ["priority", "status", "snippet"])
      if (values[k]) actions[k] = values[k];
    if (values.field) {
      const f = fields.find((f) => f.id === values.field);
      const value = convert(f, values["answer_" + f.id]);
      if (value == null) throw Error("Choose a field value.");
      actions.answer = { field: f.id, value };
    }
    if (!Object.keys(actions).length)
      throw Error("Choose an action before saving.");
    await manage({ action: "create", name: values.name, actions });
  });
  bind(edit.querySelector("[data-archive]"), () =>
    manage({ action: "archive", id: field(preview, "id").value }),
  );
}
