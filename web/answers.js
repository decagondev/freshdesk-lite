import { h, field } from "./common.js";
export function control(f, value = f.value) {
  const name = "answer_" + f.id;
  const safe = h(value ?? "");
  const label = h(f.label);
  if (f.kind === "checkbox" || f.kind === "choice") {
    const list =
      f.kind === "checkbox"
        ? [
            { key: "true", label: "Yes" },
            { key: "false", label: "No" },
          ]
        : f.options;
    return `<label>${label}<select name="${name}"><option value="">No answer</option>${list.map((o) => `<option value="${h(o.key)}" ${String(value ?? "") === o.key ? "selected" : ""}>${h(o.label)}</option>`).join("")}</select></label>`;
  }
  const limits =
    f.kind === "number"
      ? `step="any" ${f.min !== null ? `min="${f.min}"` : ""} ${f.max !== null ? `max="${f.max}"` : ""}`
      : f.kind === "text"
        ? `maxlength="${f.maxLength}"`
        : "";
  return `<label>${label}<input type="${f.kind}" name="${name}" value="${safe}" ${limits}></label>`;
}
export function convert(f, value) {
  if (value === "") return null;
  if (f.kind === "checkbox") return value === "true";
  if (f.kind === "number") return Number(value);
  return value;
}
export function classification(t) {
  if (!t.types?.length && !t.ticket_type) return "";
  const retired = t.ticket_type && !t.ticket_type.active;
  return `<label>Request type<select name="type_id"><option value="">Simple form</option>
 ${retired ? `<option value="${t.type_id}" selected>${h(t.ticket_type.name)} (retired)</option>` : ""}
 ${(t.types ?? []).map((k) => `<option value="${k.id}" ${k.id === t.type_id ? "selected" : ""}>${h(k.name)}</option>`).join("")}</select></label>
 <p class="hint" id="switch-type" hidden>Save the new type to load its fields. Earlier answers stay with their original form.</p>
 <div id="answers">${(t.fields ?? []).map((f) => (f.active && !retired ? control(f) + (f.requiredFor?.length ? `<small class="hint">Required for ${f.requiredFor.join(", ")}</small>` : "") : `<p class="hint">${h(f.label)} (retired) · ${h(f.value ?? "No answer")}</p>`)).join("")}</div>`;
}
export function answerHistory(t) {
  if (!t.answer_history?.length) return "";
  return `<details><summary>Answer history (${t.answer_history.length})</summary><ol>${t.answer_history.map((c) => `<li>v${c.version} · ${h(c.by)} · ${h(c.label)} from ${h(c.before ?? "empty")} to ${h(c.after ?? "empty")}</li>`).join("")}</ol></details>`;
}
export function edits(t, raw) {
  const values = { ...raw },
    answers = {};
  const switching =
    Object.hasOwn(values, "type_id") && (values.type_id || null) !== t.type_id;
  for (const f of t.fields ?? []) {
    const name = "answer_" + f.id;
    if (!Object.hasOwn(values, name)) continue;
    const value = convert(f, values[name]);
    if (!switching && value !== f.value) answers[f.id] = value;
    delete values[name];
  }
  if (Object.keys(answers).length) values.answers = answers;
  if (switching || values.answers) values.form_version = t.current_form_version;
  return values;
}
export function restore(form, t, previous) {
  for (const [id, value] of Object.entries(previous?.answers ?? {})) {
    const input = field(form, "answer_" + id);
    if (input) input.value = value ?? "";
  }
  const type = field(form, "type_id");
  if (!type) return;
  const update = () => {
    const switching = (type.value || null) !== t.type_id;
    form.querySelector("#switch-type").hidden = !switching;
    form.querySelector("#answers").hidden = switching;
  };
  type.onchange = update;
  update();
}
export function showMissing(form, errors) {
  for (const hint of form.querySelectorAll(".missing-answer")) {
    const input = form.querySelector('[aria-describedby="' + hint.id + '"]');
    input?.removeAttribute("aria-invalid");
    input?.removeAttribute("aria-describedby");
    hint.remove();
  }
  let first;
  for (const [id, reason] of Object.entries(errors)) {
    const input = field(form, "answer_" + id);
    if (!input || input.closest("[hidden]")) continue;
    const hint = document.createElement("small");
    hint.id = "missing-" + id;
    hint.className = "missing-answer";
    hint.textContent = reason;
    input.after(hint);
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", hint.id);
    input.addEventListener(
      "input",
      () => {
        input.removeAttribute("aria-describedby");
        hint.remove();
      },
      { once: true },
    );
    first ??= input;
  }
  if (first) requestAnimationFrame(() => first.focus());
  else if (Object.keys(errors).length) {
    const help = form.querySelector("#switch-type");
    if (help) {
      help.hidden = false;
      if (!form.querySelector("#answers")?.hidden)
        help.textContent =
          "Form requirements changed. Refresh to review the latest fields.";
    }
  }
}
