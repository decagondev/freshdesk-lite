import { $, api, bind, h, retryKey } from "./common.js";
const choices = (list, current) =>
  list
    .map(
      ([key, label]) =>
        `<option value="${key}" ${key === current ? "selected" : ""}>${h(label)}</option>`,
    )
    .join("");
const kinds = [
  ["text", "Text"],
  ["number", "Number"],
  ["date", "Date"],
  ["checkbox", "Checkbox"],
  ["choice", "Single choice"],
];
function editor(f, fields) {
  return `<form id="field-${f.id ?? "new-" + f.type_id}">
 <label>Field label<input name="label" maxlength="80" required value="${h(f.label ?? "")}"></label>
 <label>Field position<input type="number" name="position" min="1" max="999" required value="${f.position ?? 10}"></label>
 <label>Field visibility<select name="visibility">${choices(
   [
     ["staff", "Staff only"],
     ["public", "Customer and staff"],
     ["hidden", "Hidden"],
   ],
   f.visibility,
 )}</select></label>
 ${
   f.id
     ? `<label>Field availability<select name="active">${choices(
         [
           ["yes", "Active"],
           ["no", "Retired"],
         ],
         f.active ? "yes" : "no",
       )}</select></label>`
     : ""
 }
 <label class="row"><input type="checkbox" name="filterable" ${f.filterable ? "checked" : ""}>Allow inbox filtering (structured fields only)</label>
 <fieldset class="requirements"><legend>Require an answer before entering</legend>
 ${["pending", "resolved", "closed"].map((s) => `<label><input type="checkbox" name="require_${s}" ${f.requiredFor?.includes(s) ? "checked" : ""}>${s[0].toUpperCase() + s.slice(1)}</label>`).join("")}
 <small>Requirements pause for hidden or retired fields. Customer replies can always reopen a request.</small></fieldset>
 <label>Field kind<select name="kind">${choices(
   kinds.filter(([kind]) => !f.id || kind === f.kind),
   f.kind,
 )}</select></label>
 <div data-kind="text"><label>Maximum length<input name="maxLength" type="number" min="1" max="2000" value="${f.maxLength ?? 200}"></label></div>
 <div data-kind="number"><label>Minimum<input name="min" type="number" step="any" value="${f.min ?? ""}"></label><label>Maximum<input name="max" type="number" step="any" value="${f.max ?? ""}"></label></div>
 <div data-kind="choice"><label>Depends on<select name="parent_id"><option value="">Independent</option>${choices(
   fields
     .filter(
       (p) => p.type_id === f.type_id && p.id !== f.id && p.kind === "choice",
     )
     .map((p) => [p.id, p.label]),
   f.parent_id,
 )}</select></label><small data-parent></small><label>Choices<textarea name="options" rows="4" placeholder="blue = Ocean blue">${h((f.options ?? []).map((o) => (o.retired ? "!" : "") + (o.parent ? o.parent + "/" : "") + o.key + " = " + o.label).join("\n"))}</textarea></label>
 <small>One key = label per line. Start each key with a lower-case letter and keep it when renaming. For dependent choices use parent/key = label, such as desktop/search = Search. Prefix the line with ! to retire it.</small></div>
 <div><button>Publish field</button></div></form>`;
}
export function fieldEditor(types, fields, version) {
  const active = types.filter((t) => t.active);
  if (!active.length) return;
  $("#forms").insertAdjacentHTML(
    "beforeend",
    `<h2>Ticket fields</h2><p class="hint spaced">Choose a form. Hidden fields are excluded from entry. Retiring keeps earlier answers.</p>
 ${active
   .map(
     (
       t,
     ) => `<details class="panel spaced"><summary>Fields for ${h(t.name)}</summary>
 ${fields
   .filter((f) => f.type_id === t.id)
   .map(
     (f) =>
       `<details class="spaced"><summary>${f.position} · ${h(f.label)} · ${f.active ? f.visibility : "Retired"}</summary>${editor(f, fields)}</details>`,
   )
   .join("")}
 <details><summary>Add field</summary>${editor({ type_id: t.id }, fields)}</details></details>`,
   )
   .join("")}`,
  );
  for (const f of [...active.map((t) => ({ type_id: t.id })), ...fields]) {
    const form = $("#field-" + (f.id ?? "new-" + f.type_id));
    if (!form) continue;
    const kind = form.elements.namedItem("kind");
    const display = () =>
      form.querySelectorAll("[data-kind]").forEach((div) => {
        div.hidden = div.dataset.kind !== kind.value;
        for (const input of div.querySelectorAll("input,textarea,select"))
          input.disabled = div.hidden;
      });
    const parent = form.elements.namedItem("parent_id");
    parent.onchange = () => {
      const selected = fields.find((p) => p.id === parent.value);
      form.querySelector("[data-parent]").textContent = selected
        ? "Parent keys · " +
          selected.options
            .filter((o) => !o.retired)
            .map((o) => o.key)
            .join(", ")
        : "";
    };
    parent.onchange();
    kind.onchange = display;
    display();
    const key = retryKey();
    bind(form, async (v) => {
      const field = {
        label: v.label,
        position: Number(v.position),
        active: v.active !== "no",
        visibility: v.visibility,
        kind: v.kind,
        filterable: !!v.filterable,
        requiredFor: ["pending", "resolved", "closed"].filter(
          (state) => v["require_" + state],
        ),
      };
      if (v.kind === "text") field.maxLength = Number(v.maxLength);
      if (v.kind === "number")
        for (const k of ["min", "max"])
          field[k] = v[k] === "" ? null : Number(v[k]);
      if (v.kind === "choice" && v.parent_id) field.parent_id = v.parent_id;
      if (v.kind === "choice")
        field.options = v.options
          .split("\n")
          .filter((s) => s.trim())
          .map((line) => {
            const [id, ...rest] = line.split("=");
            const retired = id.trim().startsWith("!");
            const keys = id.trim().replace(/^!/, "").split("/");
            if (keys.length > 2)
              throw Error("Use one parent key before the slash.");
            return {
              key: keys.pop().trim(),
              parent: keys[0]?.trim(),
              retired: retired || undefined,
              label: rest.join("=").trim(),
            };
          });
      const body = { id: f.id, type_id: f.type_id, version, field };
      await api("admin/fields", "POST", body, key(body));
      location.reload();
    });
  }
}
