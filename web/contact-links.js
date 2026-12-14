import { $, api, h, notice, date, retryKey } from "./common.js";
export async function contactLinks(id) {
  const root = $("#contact-links");
  const path = "admin/contacts/" + id + "/link";
  const { snapshot, action, matches, member, history, shared } =
    await api(path);
  const unlink = action === "unlink";
  root.innerHTML = `<h2>Requester association</h2>
 <p>${shared ? "Shared address. Review every match before choosing a requester. " : ""}A link adds staff context only. Sign-in rights, ticket ownership and message authors stay the same.</p>
 ${matches.map((m) => `<p class="spaced"><a href="/?contacts=${m.id}">${h(m.name)}</a> · ${h(m.address)} · ${h(m.channel)} · ${m.eligible ? "Verified requester" : m.evidence ? "Channel only" : "Unverified"}${m.author_id === member && member ? " · Linked" : ""}</p>`).join("")}
 ${
   action
     ? `<form class="spaced">
 ${
   unlink
     ? ""
     : `<label>Verified requester<select required><option value="">Choose a requester</option>${matches
         .filter((m) => m.eligible)
         .map(
           (m) =>
             `<option value="${m.eligible}">${h(m.name)} · ${h(m.address)}</option>`,
         )
         .join("")}</select></label>`
 }
 <label class="row"><input type="checkbox" required>I checked the identity and confirm this ${action}</label>
 <button>${unlink ? "Unlink requester" : "Link requester"}</button></form>`
     : "<p class='hint'>Only verified inbound email contacts with an active, verified requester at the same address can be linked.</p>"
 }
 ${history.length ? `<h3>Recent changes</h3>${history.map((e) => `<p>${h(e.administrator)} · ${h(e.action)} · ${h(e.email)} · ${date(e.happened_at)}</p>`).join("")}` : ""}`;
  const form = root.querySelector("form");
  if (!form) return;
  const key = retryKey();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.inert) return;
    const body = {
      action,
      member: unlink ? member : form.querySelector("select").value,
      snapshot,
      confirmed: form.querySelector("input").checked,
    };
    form.inert = true;
    notice();
    try {
      await api(path, "POST", body, key(body));
      location.reload();
    } catch (err) {
      notice(err.message);
      form.inert = false;
    }
  };
}
