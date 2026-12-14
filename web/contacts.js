import { $, api, h, bind, retryKey } from "./common.js";
import { companyContact } from "./companies.js";
import { contactLinks } from "./contact-links.js";
const path = "agent/contacts";
const profile = (id) => "/?contacts=" + id;
function channels(person) {
  return (
    (person.channels ?? [])
      .map(
        (x) =>
          `<p>${h(x.address)} · ${h(x.channel)} · ${x.evidence ? "Verified by " + h(x.evidence) : "Unverified"}</p>`,
      )
      .join("") || '<p class="hint">No contact channel</p>'
  );
}
export async function contacts() {
  const root = $("#inbox"),
    params = new URLSearchParams(location.search);
  const id = params.get("contacts"),
    q = params.get("q") ?? "",
    after = params.get("after");
  const query = new URLSearchParams(
    id ? { id } : { q, ...(after ? { after } : {}) },
  );
  const { items, next } = await api(path + "?" + query);
  const key = retryKey();
  if (id) {
    const person = items[0];
    root.innerHTML = `<a href="/?contacts">← Contacts</a><section class="panel spaced"><h1>${h(person.name)}</h1>
 ${channels(person)}<p class="hint">${person.member_id ? "Requester linked" : "No linked sign-in"}</p>
 <form id="rename-contact"><label>Display name<input required maxlength="120" name="name" value="${h(person.name)}"></label><button>Save name</button></form></section><div id="contact-context"></div>`;
    bind($("#rename-contact"), async ({ name }) => {
      const body = { action: "rename", name, id, version: person.version };
      await api(path, "POST", body, key(body));
      location.reload();
    });
    await companyContact(person);
    if (
      document.body.dataset.role === "admin" &&
      (!person.member_id || person.member_id !== person.author_id)
    ) {
      $("#contact-context").insertAdjacentHTML(
        "beforeend",
        '<section class="panel spaced" id="contact-links"></section>',
      );
      await contactLinks(id);
    }
    return;
  }
  root.innerHTML = `<div class="line"><h1>Contacts</h1><a href="/?companies">Manage companies</a></div><p>Search this workspace by name or address. Matching addresses may belong to different people.</p>
 <div class="thread spaced"><section><form class="row filters"><input type="hidden" name="contacts" value=""><label>Find a contact<input type="search" name="q" value="${h(q)}" maxlength="254"></label><button>Search</button></form>
 ${items.map((person) => `<article class="panel spaced"><a href="${profile(person.id)}"><strong>${h(person.name)}</strong></a>${channels(person)}</article>`).join("") || "<p>No matching contacts.</p>"}
 <div class="row spaced">${after ? `<a href="/?contacts&q=${encodeURIComponent(q)}">First page</a>` : ""}${next ? `<a href="/?contacts&q=${encodeURIComponent(q)}&after=${next}">Next page</a>` : ""}</div></section>
 <aside class="panel"><h2>New contact</h2><p class="hint">No sign-in or invitation will be created. Addresses start unverified.</p>
 <form id="create-contact"><label>Display name<input required maxlength="120" name="name"></label>
 <label>Email (optional)<input type="email" maxlength="254" name="email"></label><button>Create contact</button></form></aside></div>`;
  bind($("#create-contact"), async ({ name, email }) => {
    const body = { action: "create", name, email: email.trim() || null };
    const created = await api(path, "POST", body, key(body));
    location.assign(profile(created.id));
  });
}
