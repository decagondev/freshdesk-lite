import { $, h, bind, retryKey, api } from "./common.js";
export function filterOptions(options, current) {
  const list = [...options];
  if (current && !list.some((x) => x.id === current))
    list.push({ id: current, name: "Retired or unavailable" });
  return list
    .map(
      ({ id, name }) =>
        `<option value="${h(id)}" ${id === current ? "selected" : ""}>${h(name)}</option>`,
    )
    .join("");
}
export function extraFilters(result, params) {
  const fields = result.answerFields.map((f) => ({
    id: f.id,
    name: f.form + " · " + f.label,
  }));
  const answer =
    fields.length || params.has("field")
      ? `<label class="group-filter">Answer field<select name="field"><option value="">Any field</option>${filterOptions(fields, params.get("field"))}</select></label><span id="answer-filter"></span>`
      : "";
  const deadline = result.clocks
    ? `<label class="group-filter">Deadline<select name="deadline"><option value="">Any deadline</option>${filterOptions(
        [
          { id: "due", name: "Due within 60 minutes" },
          { id: "overdue", name: "Overdue" },
          { id: "paused", name: "Paused" },
          { id: "later", name: "Due later" },
          { id: "unavailable", name: "Check calendar" },
        ],
        params.get("deadline"),
      )}</select></label>`
    : "";
  return (
    deadline +
    answer +
    ["type", "tag"]
      .map((key) => {
        const items = result[key + "s"],
          current = params.get(key);
        if (!items.length && !current) return "";
        return `<label class="group-filter">${key === "type" ? "Request type" : "Tag"}<select name="${key}"><option value="">Any ${key}</option>${filterOptions(items, current)}</select></label>`;
      })
      .join("")
  );
}
export function views({ selected, warning, views }) {
  return `${warning ? `<p class="hint spaced" role="alert">${h(warning)} No results shown. Review the filters before applying changes.</p>` : ""}
 ${selected ? `<div class="line"><h2>${h(selected.name)}</h2><form id="delete-view"><button class="secondary">Delete view</button></form></div>` : ""}
 <details class="spaced"><summary>Personal views (${views.length})</summary>
 <ul>${views.map((v) => `<li><a href="/?view=${v.id}">${h(v.name)}</a>${v.warning ? " · " + h(v.warning) : ""}</li>`).join("")}</ul>
 <form id="save-view" class="row"><label>View name<input name="name" required maxlength="80"></label>
 <button>Save current filters</button></form></details>`;
}
export function bindViews(result, params) {
  const selector = $('.filters [name="field"]');
  if (selector) {
    const render = (value) => {
      const f = result.answerFields.find((x) => x.id === selector.value);
      const target = $("#answer-filter");
      selector.setCustomValidity(
        selector.value && !f ? "Choose an available field or Any field." : "",
      );
      target.replaceChildren();
      if (!f) {
        return;
      }
      const options =
        f.kind === "checkbox"
          ? [
              { key: "true", label: "Yes" },
              { key: "false", label: "No" },
            ]
          : f.options;
      target.innerHTML = `<label>Answer value${
        options
          ? `<select name="answer" required><option value="">Choose an answer</option>${filterOptions(
              options.map((o) => ({ id: o.key, name: o.label })),
              value,
            )}</select>`
          : `<input required type="${f.kind}" step="any" name="answer" value="${h(value ?? "")}">`
      }</label>`;
    };
    selector.onchange = () => render("");
    render(params.get("answer"));
  }
  const key = retryKey();
  bind($("#save-view"), async ({ name }) => {
    const filters = Object.fromEntries(
      [...new FormData($(".filters"))].filter(([, value]) => value !== ""),
    );
    const body = { action: "save", name, filters };
    const view = await api("agent/views", "POST", body, key(body));
    location.assign("/?view=" + view.id);
  });
  bind($("#delete-view"), async () => {
    const body = { action: "delete", id: result.selected.id };
    await api("agent/views", "POST", body, key(body));
    location.assign("/");
  });
}
