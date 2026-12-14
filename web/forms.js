import { $, api, bind, h, retryKey } from "./common.js";
import { fieldEditor } from "./fields.js";
const path = "admin/forms";
function typeEditor(t) {
  return `<form id="type-${t?.id ?? "new"}">
 <label>Type name<input required maxlength="80" name="name" value="${h(t?.name ?? "")}"></label>
 <label>Position<input required type="number" name="position" min="1" max="999" value="${t?.position ?? 10}"></label>
 <label>Intake instructions<textarea maxlength="500" name="instructions">${h(t?.instructions ?? "")}</textarea></label>
 <label>Form layout<select name="layout"><option value="subject-first">Subject first</option><option value="message-first" ${t?.layout === "message-first" ? "selected" : ""}>Message first</option></select></label>
 ${t ? `<label>Type availability<select name="active"><option value="yes">Active</option><option value="no" ${t.active ? "" : "selected"}>Retired</option></select></label>` : ""}
 <div><button>Publish type</button></div></form>`;
}
export async function formEditor() {
  const { types, default_type_id, version, fields } = await api(path);
  $("#forms").innerHTML = `<h2>Request types</h2>
 <p class="hint spaced">The default applies to new tickets. Retiring a type keeps existing tickets linked. Lower positions appear first.</p>
 <form id="default-type" class="row spaced"><label>Default form<select name="id"><option value="">Simple form</option>${types
   .filter((t) => t.active)
   .map(
     (t) =>
       `<option value="${t.id}" ${t.id === default_type_id ? "selected" : ""}>${h(t.name)}</option>`,
   )
   .join("")}</select></label>
 <button>Set default</button></form>
 <details class="panel spaced"><summary>New request type</summary>${typeEditor()}</details>
 ${types.map((t) => `<details class="panel spaced"><summary>${t.position} · ${h(t.name)}${t.active ? "" : " · Retired"}</summary>${typeEditor(t)}</details>`).join("")}`;
  fieldEditor(types, fields, version);
  function save(form, make) {
    const key = retryKey();
    bind(form, async (values) => {
      const body = { version, ...make(values) };
      await api(path, "POST", body, key(body));
      location.reload();
    });
  }
  save($("#default-type"), ({ id }) => ({ action: "default", id: id || null }));
  for (const t of [null, ...types])
    save($("#type-" + (t?.id ?? "new")), ({ active, position, ...rest }) => ({
      form: { ...rest, position: Number(position) },
      ...(t
        ? { action: "update", id: t.id, active: active === "yes" }
        : { action: "create" }),
    }));
}
