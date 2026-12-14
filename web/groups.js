import { $, api, h, date, bind, retryKey } from "./common.js";
const path = "agent/groups";
export async function groups() {
  const { groups, staff } = await api(path);
  const admin = document.body.dataset.role === "admin";
  const editor = (group) => `<form id="team-${group?.id ?? "new"}">
 ${
   admin
     ? `<label>Group name<input required maxlength="100" name="name" value="${h(group?.name ?? "")}"></label>
 ${group ? `<label>Availability<select name="active"><option value="yes">Active</option><option value="no" ${group.active ? "" : "selected"}>Retired</option></select></label>` : ""}`
     : ""
 }
 <fieldset><legend>Staff</legend>${staff
   .map((person) => {
     const membership = group?.roster.find((m) => m.id === person.id);
     if (!admin && membership?.lead) return `<p>${h(person.name)} · Lead</p>`;
     return `<label>${h(person.name)}<select name="${person.id}">
 <option value="">Outside group</option><option value="member" ${membership && !membership.lead ? "selected" : ""}>Member</option>
 ${admin ? `<option value="lead" ${membership?.lead ? "selected" : ""}>Lead</option>` : ""}</select></label>`;
   })
   .join("")}</fieldset>
 <div><button>${group ? "Save group" : "Create group"}</button></div></form>`;
  $("#inbox").innerHTML =
    `<h1>Support groups</h1><p class="hint spaced">${admin ? "Leads can change membership in their active groups. Removing a member releases their group work. Retiring a group returns its open work to the unassigned inbox and keeps the roster and history." : "You can change membership in groups you lead. Ask an administrator to change a lead."}</p>
 ${admin ? `<details class="panel spaced"><summary>New group</summary>${editor()}</details>` : ""}
 ${
   groups
     .map(
       (
         g,
       ) => `<details class="panel spaced"><summary>${h(g.name)} · ${g.active ? "Active" : "Retired"} · ${g.roster.length} staff</summary>
 ${editor(g)}<details><summary>Group history</summary><ol>${g.history.map((r) => `<li>v${r.version} · ${h(r.name)} · ${r.active ? "Active" : "Retired"} · ${date(r.at)}</li>`).join("")}</ol></details></details>`,
     )
     .join("") || "<p>No groups to manage.</p>"
 }`;
  function wire(group) {
    const key = retryKey();
    bind($("#team-" + (group?.id ?? "new")), async (values) => {
      const roster = staff.flatMap(({ id }) =>
        !admin && group.roster.some((m) => m.id === id && m.lead)
          ? [{ id, lead: true }]
          : values[id]
            ? [{ id, lead: values[id] === "lead" }]
            : [],
      );
      const body = {
        roster,
        name: values.name ?? group.name,
        ...(group
          ? {
              action: "update",
              version: group.version,
              id: group.id,
              active: admin ? values.active === "yes" : true,
            }
          : { action: "create" }),
      };
      await api(path, "POST", body, key(body));
      location.reload();
    });
  }
  if (admin) wire();
  groups.forEach(wire);
}
