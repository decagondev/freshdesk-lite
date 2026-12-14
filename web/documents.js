import { $, api, bind, h, retryKey } from "./common.js";
const choices = [
  ["text/plain", "Plain text (.txt)"],
  ["image/png", "PNG (.png)"],
  ["image/jpeg", "JPEG (.jpg, .jpeg)"],
];
const reasons = {
  pending: "Waiting for upload or screening",
  rejected: "Rejected by simulator",
  unavailable: "Screening unavailable",
  oversized: "Above workspace limit",
  unsupported: "Type disabled or unknown",
  mismatch: "File name, declared type or content mismatch",
};
export async function documents(feedback = "") {
  const path = "admin/documents";
  const { policy: p, held } = await api(path);
  $("#inbox").innerHTML =
    `<section class="intake"><span class="eyebrow">Local simulation · Revision ${p.version}</span>
 <h1>Document screening</h1>
 <p>Only use synthetic files. The simulator checks format and applies a test verdict. It cannot check for real threats.</p>
 <form class="panel" id="document-policy">
 <label>Screening mode<select name="mode">${[
   ["off", "Off"],
   ["simulated", "Simulated screening"],
   ["outage", "Simulate unavailable service"],
 ]
   .map(
     ([value, label]) =>
       `<option value="${value}" ${value === p.mode ? "selected" : ""}>${label}</option>`,
   )
   .join("")}</select></label>
 <fieldset><legend>Accepted formats</legend>
 ${choices.map(([mime, label], i) => `<label class="row"><input name="type${i}" type="checkbox" ${p.types.includes(mime) ? "checked" : ""}>${label}</label>`).join("")}</fieldset>
 <label>Maximum bytes per file<input type="number" name="limit" value="${p.limit}" min="1" max="1048576" required></label>
 <p class="hint">Choose at least one type before enabling uploads. The hard limit is 1 MiB. Blocked files remain unavailable until a successful check.</p>
 <div><button>Save document policy</button></div></form>
 <p id="feedback" tabindex="-1" role="status">${h(feedback)}</p>
 <section class="panel"><h2>Withheld files</h2>${held.map((row) => `<p>${h(reasons[row.reason])} · ${row.count}</p>`).join("") || "<p>No pending or withheld files.</p>"}
 <a href="/?documents">Refresh counts</a></section></section>`;
  if (feedback) $("#feedback").focus();
  const key = retryKey();
  bind($("#document-policy"), async (values) => {
    const types = choices
      .filter((_, i) => values["type" + i])
      .map(([mime]) => mime);
    const body = {
      mode: values.mode,
      limit: Number(values.limit),
      types,
      version: p.version,
    };
    await api(path, "POST", body, key(body));
    await documents("Document policy updated.");
  });
}
