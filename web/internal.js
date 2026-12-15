import { $, api, bind, h, retryKey } from "./common.js";
export async function internal() {
  const { articles, drafts, enabled, groups } = await api("agent/internal");
  const admin = document.body.dataset.role === "admin";
  const id = new URLSearchParams(location.search).get("internal");
  const draft = drafts?.find((a) => a.id === id);
  const approved = articles.find((a) => a.id === id);
  const save = retryKey();
  async function submit(input) {
    const result = await api("admin/internal", "POST", input, save(input));
    location.assign("/?internal=" + (result.id ?? ""));
  }
  $("#inbox").innerHTML = `<span class="eyebrow">Knowledge · staff only</span>
<div class="line"><h1>Staff guides</h1>${admin ? `<form id="toggle"><button class="secondary">${enabled ? "Disable" : "Enable"} staff guides</button></form>` : ""}</div>
<p>${enabled ? "Approved guides are visible to the selected team and administrators. Keep these instructions out of customer replies." : "Staff guides are switched off. Existing revisions are retained."}</p>
${
  enabled
    ? `<div class="thread">
<aside class="panel"><h2>${admin ? "Review queue" : "Team library"}</h2>
${admin ? '<a href="/?internal" class="button">New guide</a>' : ""}
${(drafts ?? articles).map((a) => `<a href="/?internal=${a.id}" class="request"><span><strong>${h(a.title)}</strong><span class="hint">${h(a.name)} · ${admin && a.action !== "approve" ? "Draft" : "Approved"}</span></span></a>`).join("") || "<p>No guides yet.</p>"}</aside>
<div>
${approved ? `<article class="panel"><span class="eyebrow">Approved · ${h(approved.name)} · v${approved.revision}</span><h2>${h(approved.title)}</h2><p class="body">${h(approved.body)}</p></article>` : ""}
${
  admin
    ? `<section class="panel"><h2>${draft ? "Review version " + draft.version : "New staff guide"}</h2>
<p class="hint">Save your changes before approval. The saved audience and text take effect together on approval.</p>
${
  groups.length
    ? `<form id="guide">
<label>Audience<select name="team" required><option value="">Choose a team</option>${groups.map((g) => `<option value="${g.id}" ${draft?.team === g.id ? "selected" : ""}>${h(g.name)}</option>`).join("")}</select></label>
<label>Guide title<input name="title" maxlength="100" value="${h(draft?.title ?? "")}" required></label>
<label>Instructions<textarea name="body" rows="7" maxlength="20000" required>${h(draft?.body ?? "")}</textarea></label>
<button>Save staff draft</button></form>`
    : "<p>Create an active group to start.</p>"
}
<div class="row spaced" id="decide">
${draft && draft.action !== "approve" && groups.some((g) => g.id === draft.team) ? `<form id="approve"><button>Approve for ${h(draft.name)}</button></form>` : ""}
${draft?.approved ? '<form id="withdraw"><button class="secondary">Withdraw guide</button></form>' : ""}
</div></section>`
    : approved
      ? ""
      : "<p>Choose a guide from your library.</p>"
}
</div></div>`
    : ""
}`;
  bind($("#toggle"), () => submit({ action: "toggle", enabled: !enabled }));
  if ($("#guide")) $("#guide").oninput = () => ($("#decide").hidden = true);
  bind($("#guide"), (values) =>
    submit({
      ...values,
      ...(draft
        ? { action: "save", id, version: draft.version }
        : { action: "create" }),
    }),
  );
  for (const action of ["approve", "withdraw"])
    bind($("#" + action), () => submit({ action, id, version: draft.version }));
}
