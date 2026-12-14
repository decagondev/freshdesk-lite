import { $, api, bind, h, retryKey } from "./common.js";
export function mailboxes(refresh, boxes, { groups }) {
  const path = "admin/mailboxes";
  const active = groups.filter((g) => g.active);
  const group = (id) =>
    `<label>Default group<select name="group"><option value="">No group</option>${active.map((g) => `<option value="${g.id}" ${g.id === id ? "selected" : ""}>${h(g.name)}</option>`).join("")}</select></label>${id && !active.some((g) => g.id === id) ? "<p>Previous group retired. New requests will arrive without a group.</p>" : ""}`;
  $("#mailboxes").innerHTML = `<h2>Receiving mailboxes</h2>
 <p>Local simulation uses .example addresses. Each address belongs to one mailbox. Pausing holds queued replies and keeps addresses reserved.</p>
 ${boxes
   .map(
     (
       b,
       i,
     ) => `<details class="spaced"><summary>${h(b.address)} · ${b.active ? "Active" : "Paused"}</summary>
 <p>Queued or uncertain replies · ${b.pending}</p><p>Permitted sender · ${h(b.sender)}</p><p>Aliases · ${h(b.aliases.join(", ") || "None")}</p>
 <form id="box-${i}">${group(b.group_id)}<label>Mailbox intake and replies<select name="active"><option value="yes">Active</option><option value="no" ${b.active ? "" : "selected"}>Paused</option></select></label>
 <button>Save mailbox</button></form></details>`,
   )
   .join("")}
 <details class="spaced"><summary>Register mailbox</summary>
 <form id="register-box"><label>Primary address<input name="address" type="email" required></label>
 <label>Aliases, separated by commas<input name="aliases"></label>
 <label>Permitted sender<input name="sender" type="email" placeholder="Defaults to primary address"></label>
 <small>Use the primary address or one of the aliases. Addresses and sender stay fixed after registration.</small>
 ${group(null)}<button>Register addresses</button></form></details>`;
  const connect = (form, b) => {
    const key = retryKey();
    bind(form, async (v) => {
      const data = b
        ? {
            action: "update",
            address: b.address,
            version: b.version,
            active: v.active === "yes",
          }
        : {
            action: "register",
            address: v.address,
            aliases: v.aliases
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            sender: v.sender || v.address,
          };
      data.group_id = v.group || null;
      await api(path, "POST", data, key(data));
      await refresh(b ? "Mailbox updated." : "Mailbox registered.");
    });
  };
  boxes.forEach((b, i) => connect($("#box-" + i), b));
  connect($("#register-box"));
}
