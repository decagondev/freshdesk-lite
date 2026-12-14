import { $, h, bind, api, retryKey } from "./common.js";
export async function library() {
  const items = await api("agent/snippets");
  const current = items.find(
    (i) => i.id === new URLSearchParams(location.search).get("library"),
  );
  const admin = document.body.dataset.role === "admin";
  const locked = current?.scope === "team" && !admin;
  $("#inbox").innerHTML =
    `<div class="line"><h1>Saved replies</h1><a class="button" href="/?library">New reply</a></div>
 <div class="thread"><aside class="panel"><h2>Folders</h2>${items.map((i) => `<a class="request" href="/?library=${i.id}"><span><strong>${h(i.name)}</strong><br><small>${h(i.folder)} · ${i.scope}</small></span></a>`).join("") || "<p>Your reply library is empty.</p>"}</aside>
 <section class="panel"><span class="eyebrow">${current ? current.scope + " · v" + current.version : "New reply"}</span>
 <form class="spaced" id="snippet">
 ${!current && admin ? '<label>Visibility<select name="scope"><option value="personal">Only me</option><option value="team">Whole team</option></select></label>' : ""}
 <label>Folder<input name="folder" maxlength="80" required value="${h(current?.folder ?? "")}"></label>
 <label>Reply name<input name="name" maxlength="80" required value="${h(current?.name ?? "")}"></label>
 <label>Reply text<textarea name="body" maxlength="5000" rows="7" required>${h(current?.body ?? "")}</textarea></label>
 <p class="hint">Available placeholders · {{requester}}, {{number}}, {{agent}}</p>
 ${locked ? "<p>Only administrators can change team replies.</p>" : "<div><button>Save reply</button></div>"}</form>
 ${current && !locked ? '<form class="spaced" id="archive"><button class="secondary">Archive reply</button></form>' : ""}</section></div>`;
  if (locked) {
    for (const el of $("#snippet").elements) el.readOnly = true;
    return;
  }
  const key = retryKey();
  for (const mode of ["snippet", "archive"])
    bind($("#" + mode), async (values) => {
      const data = current
        ? {
            id: current.id,
            version: current.version,
            action: mode === "archive" ? "archive" : "update",
            ...values,
          }
        : { action: "create", scope: "personal", ...values };
      const result = await api("agent/snippets", "POST", data, key(data));
      location.assign("/?library=" + (mode === "archive" ? "" : result.id));
    });
}
