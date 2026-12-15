import { api } from "./common.js";
import { insertText } from "./insert.js";
export function references(host, path, destination) {
  const privateNote = destination === "notes";
  const area = document.querySelector("#" + destination + " textarea");
  const panel = document.createElement("details");
  panel.dataset.guides = "";
  panel.innerHTML = `<summary>${privateNote ? "Search staff guides" : "Search public articles"}</summary>
 <p class="hint">${privateNote ? "Staff only. A saved note is visible to staff with ticket access." : "Only published excerpts can be inserted. Review and edit your reply before sending."}</p>
 <form><label>${privateNote ? "Staff guide keywords" : "Public article keywords"}<input type="search" maxlength="120" autocomplete="off"></label><button class="secondary">Find excerpts</button></form>
 <label>Choose an excerpt<select disabled></select></label>
 <p class="guide-preview" role="status"></p><button type="button" disabled>${privateNote ? "Insert into private note" : "Reviewed · insert excerpt into reply"}</button>`;
  host.append(panel);
  const search = panel.querySelector("input"),
    select = panel.querySelector("select"),
    preview = panel.querySelector(".guide-preview"),
    add = panel.querySelector('[type="button"]');
  let generation = 0,
    items = [];
  const reset = (message = "") => {
    generation++;
    items = [];
    select.replaceChildren();
    select.disabled = add.disabled = true;
    preview.textContent = message;
  };
  const active = (id) =>
    id === generation && panel.open && panel.isConnected && !host.hidden;
  const read = (data) =>
    api(path + "/guidance", "POST", { destination, ...data });
  panel.ontoggle = () => {
    if (!panel.open) {
      reset();
      search.value = "";
    }
  };
  search.oninput = () => reset();
  panel.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    reset("Searching…");
    const token = generation;
    try {
      const results = await read({ query: search.value });
      if (!active(token)) return;
      if (!results.length) return reset("No matching excerpts.");
      items = results;
      select.replaceChildren(
        new Option("Select to review", ""),
        ...items.map(
          (v, i) => new Option(v.title + " · v" + v.revision, String(i)),
        ),
      );
      select.disabled = false;
      preview.textContent = "Choose an excerpt to review.";
    } catch (err) {
      if (active(token)) reset(err.message);
    }
  };
  select.onchange = () => {
    generation++;
    const item = items[select.value];
    add.disabled = !item;
    preview.textContent = item
      ? item.excerpt + (item.truncated ? " … (excerpt)" : "")
      : "";
  };
  add.onclick = async () => {
    const item = items[select.value];
    if (!item) return;
    add.disabled = true;
    const token = ++generation;
    try {
      const result = await read({
        reviewed: true,
        id: item.id,
        revision: item.revision,
      });
      if (!active(token)) return;
      if (
        result.destination !== destination ||
        result.id !== item.id ||
        result.revision !== item.revision ||
        result.excerpt !== item.excerpt
      )
        return reset("Excerpt changed. Search again.");
      if (insertText(area, result.excerpt)) panel.open = false;
    } catch (err) {
      if (active(token))
        reset(
          err.status === 404
            ? "Excerpt unavailable. Search again."
            : err.message,
        );
    }
  };
}
