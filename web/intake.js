import { $, h, api, field } from "./common.js";
import { control, convert, linkChoices } from "./answers.js";

export function intakeFields() {
  const form = $("#intake");
  let config = JSON.parse(form.dataset.config);
  let selected = config.default_type_id;
  const drafts = new Map();
  const type = () => config.types.find((t) => t.id === selected);
  function remember() {
    for (const f of type()?.fields ?? []) {
      const el = field(form, "answer_" + f.id);
      if (el) drafts.set(f.id, el.value);
    }
  }
  function render() {
    const current = type();
    $(".intake h1").textContent = current?.name ?? "How can we help?";
    $(".intake h1 + p").textContent =
      current?.instructions ||
      "Tell the support team what happened and what you were trying to do.";
    const first = field(
      form,
      current?.layout === "message-first" ? "body" : "subject",
    ).closest("label");
    if (first !== form.firstElementChild) form.prepend(first);
    const root = $("#public-fields");
    root.hidden = !current?.fields.length;
    root.innerHTML = (current?.fields ?? [])
      .map((f) => control(f, drafts.get(f.id)))
      .join("");
    linkChoices(form, current?.fields ?? []);
  }
  function chooser() {
    const root = $("#request-type");
    root.hidden = !config.types.length;
    root.innerHTML = !config.types.length
      ? ""
      : `<label>Request type<select form="intake" name="type_id">${config.default_type_id ? "" : '<option value="">General request</option>'}
 ${config.types.map((t) => `<option value="${t.id}" ${selected === t.id ? "selected" : ""}>${h(t.name)}</option>`).join("")}</select></label>`;
    const selector = field(form, "type_id");
    if (selector)
      selector.onchange = () => {
        remember();
        selected = selector.value || null;
        render();
      };
    render();
  }
  chooser();
  return {
    collect(values) {
      const { subject, body, attachment } = values;
      const result = {
        subject,
        body,
        attachment,
        documents: values.documents,
        form_version: config.version,
      };
      if (selected) result.type_id = selected;
      const answers = {};
      for (const f of type()?.fields ?? []) {
        const value = convert(f, values["answer_" + f.id]);
        if (value !== null) answers[f.id] = value;
      }
      if (Object.keys(answers).length) result.answers = answers;
      return result;
    },
    async refresh() {
      remember();
      config = await api("me/form");
      if (!type()) selected = config.default_type_id;
      chooser();
    },
  };
}
