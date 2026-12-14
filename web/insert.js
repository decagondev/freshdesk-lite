import { api } from "./common.js";

export function insertText(area, text) {
  if (area.readOnly || area.disabled || !area.isConnected) return false;
  if (
    area.value.length -
      (area.selectionEnd - area.selectionStart) +
      text.length >
    area.maxLength
  )
    throw Error("Shorten the draft before inserting.");
  area.setRangeText(text, area.selectionStart, area.selectionEnd, "end");
  area.dispatchEvent(new Event("input", { bubbles: true }));
  area.focus();
  return true;
}

export function savedReplies(host, path, area) {
  const panel = document.createElement("details");
  panel.innerHTML = `<summary>Use a saved reply</summary>
 <label>Search saved replies<input type="search" autocomplete="off"></label>
 <label>Matching replies<select></select></label>
 <p role="status" class="preview"></p>
 <button type="button" disabled>Insert into reply</button>`;
  host.append(panel);
  const search = panel.querySelector("input"),
    select = panel.querySelector("select"),
    preview = panel.querySelector("p"),
    add = panel.querySelector("button");
  let items = [],
    serial = 0,
    current;
  function reset(message) {
    serial++;
    preview.textContent = message;
    add.disabled = true;
    current = null;
  }
  function filter() {
    const q = search.value.trim().toLowerCase();
    const matches = items.filter((s) =>
      [s.folder, s.name, s.body].some((v) => v.toLowerCase().includes(q)),
    );
    select.replaceChildren(
      new Option("Choose a reply", ""),
      ...matches.map(
        (s) =>
          new Option(s.folder + " · " + s.name + " (" + s.scope + ")", s.id),
      ),
    );
    reset(
      matches.length ? "Choose a reply to preview." : "No matching replies.",
    );
  }
  search.oninput = filter;
  panel.ontoggle = async () => {
    items = [];
    select.replaceChildren();
    reset("Loading…");
    if (!panel.open) return;
    const token = serial;
    search.disabled = true;
    try {
      const list = await api("agent/snippets");
      if (serial !== token) return;
      items = list;
      filter();
    } catch (e) {
      if (serial === token) reset(e.message);
    } finally {
      if (panel.open) search.disabled = false;
    }
  };
  async function render(insert) {
    const id = select.value,
      previous = current;
    reset(id ? "Loading…" : "Choose a reply to preview.");
    if (!id) return;
    const token = serial;
    try {
      const result = await api(path + "/snippets/" + id);
      if (serial !== token || host.hidden || !panel.open) return;
      if (
        insert &&
        previous?.version === result.version &&
        previous.text === result.text
      ) {
        if (insertText(area, result.text)) panel.open = false;
        return;
      }
      current = result;
      preview.textContent =
        (insert ? "Reply changed. Review before inserting.\n" : "") +
        result.text;
      add.disabled = false;
    } catch (e) {
      if (serial === token) reset(e.message);
    }
  }
  select.onchange = () => render(false);
  add.onclick = () => render(true);
}
