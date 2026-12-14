import { $, api, h, bind, retryKey, field } from "./common.js";
const path = "admin/staff-access";
export async function staffAccess() {
  const list = await api(path);
  $("#inbox").innerHTML = `<h1>Staff access</h1>
 <p class="hint spaced">Workspace agents see all tickets. Restricted agents see their own tickets in their active groups. Scoped leads see assigned work in the groups they lead. The two exceptions below are independent. Changing access keeps ticket assignments in place. Review them before saving.</p>
 ${
   list
     .map(
       (
         m,
       ) => `<details class="panel spaced"><summary>${h(m.name)} · ${m.scope}</summary>
 <form id="access-${m.id}"><label>Ticket access<select name="scope">
 <option value="workspace">Workspace agent</option><option value="restricted">Restricted agent</option><option value="lead">Scoped lead</option></select></label>
 <fieldset class="requirements"><legend>Exceptions</legend>
 <label><input type="checkbox" name="unassigned" ${m.unassigned ? "checked" : ""}>Include unassigned tickets</label>
 <label><input type="checkbox" name="outside" ${m.outside ? "checked" : ""}>Include other groups and tickets without a group</label>
 </fieldset><div><button>Save access</button></div></form></details>`,
     )
     .join("") || "<p>No active agents.</p>"
 }`;
  for (const m of list) {
    const form = $("#access-" + m.id);
    const scope = field(form, "scope");
    scope.value = m.scope;
    const sync = () =>
      (form.querySelector("fieldset").disabled = scope.value === "workspace");
    scope.onchange = sync;
    sync();
    const key = retryKey();
    bind(form, async (v) => {
      const body = {
        id: m.id,
        version: m.version,
        scope: v.scope,
        unassigned: !!v.unassigned,
        outside: !!v.outside,
      };
      await api(path, "POST", body, key(body));
      location.reload();
    });
  }
}
