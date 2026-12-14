import { $, h, api, bind, retryKey } from "./common.js";
export async function editor() {
  const articles = await api("agent/articles");
  const id = new URLSearchParams(location.search).get("editor");
  const item = articles.find((a) => a.id === id);
  const admin = document.body.dataset.role === "admin";
  const published = item?.published;
  $("#inbox").innerHTML =
    `<span class="eyebrow">Knowledge base</span><div class="line"><h1>Articles</h1><a class="button" href="/?editor">New article</a></div>
 <div class="thread"><aside class="panel"><h2>Library</h2>
 ${
   articles
     .map(
       (
         a,
       ) => `<a href="/?editor=${a.id}" class="request"><span><strong>${h(a.title)}</strong>
 <span class="hint">${h(a.category)} / ${h(a.folder)} · ${a.latest === a.published ? "Published" : "Draft"} v${a.latest}</span></span></a>`,
     )
     .join("") || "<p>Create your first draft.</p>"
 }</aside>
 <section class="panel"><h2>${item ? "Revision " + item.latest : "New draft"}</h2>
 <p class="hint">${published ? "Customers see version " + published + "." : "This article is not published."} Save before approval.</p>
 <form id="draft" class="spaced">${["category", "folder", "title"].map((name) => `<label>${name[0].toUpperCase() + name.slice(1)}<input name="${name}" value="${h(item?.[name] ?? "")}" required maxlength="100"></label>`).join("")}
 <label>Article text<textarea name="body" rows="10" required maxlength="20000">${h(item?.body ?? "")}</textarea></label>
 <div><button>Save draft</button></div></form>
 <div class="row spaced" id="moderation">${admin && item ? `${published !== item.latest ? '<form id="publish"><button>Publish revision</button></form>' : ""}${published ? '<form id="withdraw"><button class="secondary">Withdraw article</button></form>' : ""}` : ""}</div>
 </section></div>`;
  $("#draft").oninput = () => ($("#moderation").hidden = true);
  const key = retryKey();
  bind($("#draft"), async (values) => {
    const input = item ? { ...values, id, version: item.version } : values;
    const result = await api("agent/articles", "POST", input, key(input));
    location.assign("/?editor=" + result.id);
  });
  for (const action of ["publish", "withdraw"])
    bind($("#" + action), async () => {
      const input = { id, version: item.version, action };
      await api("admin/articles", "POST", input, key(input));
      location.reload();
    });
}
