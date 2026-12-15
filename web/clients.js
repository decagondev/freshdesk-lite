import { $, api, bind, date, h, notice, retryKey } from "./common.js";
const path = "admin/clients";
const days =
  '<label>Valid for days<input name="days" type="number" min="1" max="90" required value="7"></label>';
export async function clients() {
  const root = $("#inbox");
  const data = await api(path);
  root.innerHTML = `<section class="intake">
 <a href="/?connectors">← Connectors</a><h1>Service identities</h1>
 <p>Local simulation only. Grant each client the permissions it needs. A public reply still needs staff approval.</p>
 <section id="issued" class="panel" hidden><h2>Shown once</h2>
 <p>Keep this local credential private. If you lose it, rotate the client.</p>
 <label>New credential<input readonly autocomplete="off" spellcheck="false"></label>
 <button type="button">Dismiss credential</button></section>
 <p id="feedback" role="status" tabindex="-1"></p>
 <details class="panel"><summary>Issue a client</summary><form id="issue">
 <label>Client label<input name="label" maxlength="64" required></label>
 <label>Ticket access<select name="team" required><option value="">Choose access</option>${data.groups.map((g) => `<option value="${g.id}">${h(g.name)}</option>`).join("")}<option value="all">Whole workspace</option></select></label>
 <fieldset><legend>Permissions</legend>${[
   ["read", "Read records"],
   ["reports", "Read aggregate reports"],
   ["note", "Add private notes"],
   ["reply", "Propose public replies"],
 ]
   .map(
     ([name, label]) =>
       `<label class="row"><input type="checkbox" name="${name}">${label}</label>`,
   )
   .join("")}</fieldset>
 ${days}<button>Issue credential</button></form></details>
 <section id="client-list">${data.clients
   .map(
     (
       r,
     ) => `<article class="panel spaced"><h2>${h(r.label)} · ${h(r.state)}</h2>
 <p>${h(r.team ?? "Whole workspace")} · ${h(r.scopes.join(", "))} · v${r.version}</p>
 <p>Expires ${date(r.expires_at)}<br>Last used · ${r.last_used_at ? date(r.last_used_at) : "Never"} · ${r.uses} successful requests</p>
 ${
   r.state === "revoked"
     ? ""
     : `<details><summary>Manage credential</summary><p>Rotating invalidates the current credential immediately. Revocation is permanent.</p><form id="rotate-${r.id}">${days}<button>Rotate credential</button></form>
 <form id="revoke-${r.id}"><button class="secondary">Revoke client</button></form></details>`
 }</article>`,
   )
   .join("")}</section></section>`;
  function clear() {
    $("#issued input").value = "";
    $("#issued").hidden = true;
  }
  $("#issued button").onclick = clear;
  window.onpagehide = clear;
  function connect(id, body) {
    const key = retryKey();
    bind($(id), async (values) => {
      const input = body(values);
      if (input.scopes && !input.scopes.length) {
        notice("Select at least one permission.");
        return;
      }
      const result = await api(path, "POST", input, key(input));
      await clients();
      if (result.credential) {
        $("#issued").hidden = false;
        $("#issued input").value = result.credential;
        $("#issued input").focus();
      } else {
        $("#feedback").textContent =
          input.action === "revoke"
            ? "Client revoked."
            : "Already issued. Rotate to get a new credential.";
        $("#feedback").focus();
      }
    });
  }
  connect("#issue", (v) => ({
    action: "issue",
    label: v.label,
    days: Number(v.days),
    group_id: v.team === "all" ? null : v.team,
    scopes: ["read", "note", "reply", "reports"].filter((name) => v[name]),
  }));
  for (const row of data.clients.filter((r) => r.state !== "revoked")) {
    const target = { id: row.id, version: row.version };
    connect("#rotate-" + row.id, (v) => ({
      action: "rotate",
      ...target,
      days: Number(v.days),
    }));
    connect("#revoke-" + row.id, () => ({ action: "revoke", ...target }));
  }
}
