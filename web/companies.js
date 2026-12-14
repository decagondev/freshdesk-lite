import { $, api, h, bind, retryKey } from "./common.js";
const path = "agent/companies";
export const companyOptions = (list, selected) =>
  `<option value="">No company</option>${list.map((c) => `<option value="${c.id}" ${c.id === selected ? "selected" : ""}>${h(c.name)}</option>`).join("")}`;
function save(form, make) {
  const key = retryKey();
  bind(form, async (values) => {
    const body = make(values);
    await api(path, "POST", body, key(body));
    location.reload();
  });
}
export async function companyDirectory() {
  const rows = await api(path);
  $("#inbox").innerHTML = `<a href="/?contacts">← Contacts</a><h1>Companies</h1>
 <form id="create-company" class="row spaced"><label>Company name<input name="name" required maxlength="120"></label><button>Add company</button></form>
 <p class="hint spaced">Renaming changes the label across this workspace. Assign a company from a contact or ticket.</p>
 ${rows.map((c) => `<details class="panel spaced"><summary>${h(c.name)}</summary><form id="company-${c.id}"><label>New name<input required name="name" maxlength="120" value="${h(c.name)}"></label><button>Rename company</button></form></details>`).join("")}`;
  save($("#create-company"), ({ name }) => ({ action: "create", name }));
  for (const { id, version } of rows)
    save($("#company-" + id), ({ name }) => ({
      action: "rename",
      name,
      id,
      version,
    }));
}
export async function companyContact(person) {
  const list = await api(path);
  $("#contact-context").insertAdjacentHTML(
    "beforeend",
    `<section class="panel spaced"><div class="line"><h2>Company</h2><a href="/?companies">Manage companies</a></div>
 <p class="hint">New tickets inherit this company. Existing tickets keep their own association.</p>
 <form id="associate"><label>Contact company<select name="company">${companyOptions(list, person.company_id)}</select></label><button>Save company</button></form></section>`,
  );
  save($("#associate"), ({ company }) => ({
    action: "associate",
    id: person.id,
    version: person.version,
    company: company || null,
  }));
}
