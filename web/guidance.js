import { $, api, h, bind, field } from "./common.js";

export async function guidance() {
  const params = new URLSearchParams(location.search);
  const inline = !!$("#intake");
  const workspace = inline
    ? document.body.dataset.workspace
    : params.get("help");
  const url = "workspace=" + encodeURIComponent(workspace);
  const link = (id) =>
    "/?help=" + encodeURIComponent(workspace) + (id ? "&article=" + id : "");
  const id = params.get("article");
  const root = $("#guidance");
  if (!inline && id) {
    const item = await api("articles/" + encodeURIComponent(id) + "?" + url);
    root.innerHTML = `<a href="${link()}">← Help centre</a>
   <article class="panel guide spaced"><span class="eyebrow">${h(item.category)} / ${h(item.folder)}</span>
   <h1>${h(item.title)}</h1><p>${h(item.body)}</p></article><p class="spaced"><a href="/">Contact support</a></p>`;
    return;
  }
  root.innerHTML = `${inline ? "" : "<h1>Help centre</h1>"}
 <form id="search-guides" class="row filters"><label class="search">Find an article<input name="q" type="search" maxlength="160"></label>
 <button>Search</button></form><div id="results" aria-live="polite"></div>
 <p class="spaced">${inline ? '<button class="secondary" id="ask">Continue to request</button>' : '<a href="/">Contact support</a>'}</p>`;
  const form = $("#search-guides"),
    results = $("#results");
  let seq = 0;
  async function search({ q }) {
    const n = ++seq;
    const hits = await api("articles?" + url + "&q=" + encodeURIComponent(q));
    if (n !== seq) return;
    const render = (
      row,
    ) => `<a class="request" href="${h(link(row.id))}" ${inline ? 'target="_blank" rel="noopener"' : ""}>
   <span><strong>${h(row.title)}</strong><span class="hint">${h(row.category)} / ${h(row.folder)} · ${h(row.excerpt)}</span></span></a>`;
    results.innerHTML = q
      ? hits.map(render).join("")
      : [...new Set(hits.map((a) => a.category))]
          .map(
            (category) =>
              `<details><summary>${h(category)}</summary>${hits
                .filter((a) => a.category === category)
                .map(render)
                .join("")}</details>`,
          )
          .join("");
    if (!hits.length)
      results.textContent = q
        ? "No matching guidance. You can still ask the team."
        : "No articles published yet.";
  }
  bind(form, search);
  if (inline) {
    $("#ask").onclick = () => {
      const subject = field($("#intake"), "subject");
      if (!subject.value) subject.value = field(form, "q").value;
      $("#guides").open = false;
      subject.focus();
    };
    $("#guides").ontoggle = () => {
      if ($("#guides").open)
        search({ q: field(form, "q").value }).catch(
          () =>
            (results.textContent =
              "Search unavailable. You can still submit a request."),
        );
    };
  } else await search({ q: "" });
}
