import { capabilityEditor } from "./capabilities.js";
import { $, h, api, retryKey, notice } from "./common.js";
import { priorities, options } from "./inbox.js";
const describe = (result, staff) => {
  if (result.reason === "disabled")
    return "Routing is off. Keep manual triage.";
  if (result.reason === "no_match")
    return "No matching rule. Keep manual triage.";
  const { position, name, conditions, action, specialist } = result;
  if (specialist?.fallback)
    return (
      "Rule " +
      position +
      " · " +
      name +
      " · Manual triage · " +
      specialist.fallback
    );
  const when = [
    specialist?.product,
    specialist?.module,
    conditions.mailbox && "mailbox equals " + conditions.mailbox,
    conditions.contains && "subject contains “" + conditions.contains + "”",
  ].filter(Boolean);
  const then = [
    specialist?.team &&
      "route to " + specialist.team + " for " + specialist.skill,
    action.assignee &&
      "assign to " + staff.find((s) => s.id === action.assignee)?.name,
    action.priority && "set " + action.priority + " priority",
  ].filter(Boolean);
  return (
    "Rule " +
    position +
    " · " +
    name +
    " matched first because " +
    when.join(" and ") +
    ". Result · " +
    then.join(" and ") +
    "."
  );
};
export async function routing() {
  const path = "admin/routing";
  const [stored, members, capabilities] = await Promise.all([
    api(path),
    api("admin/members"),
    api("admin/capabilities"),
  ]);
  const skills = capabilityEditor(capabilities);
  const staff = members.filter((m) => m.active && m.role !== "requester");
  const root = $("#inbox");
  root.innerHTML = `<div class="line"><h1>Routing rules</h1><span id="rule-version" class="eyebrow"></span></div>
 <p>Only the first enabled match applies. Supply at least one condition and one action per rule.</p>
 <div class="thread spaced"><section><form id="rules">
 <label>Routing<select name="mode"><option value="off">Off · manual triage</option><option value="on">On · first match</option></select></label>
 <div id="ordered"></div>
 <div class="row"><button type="button" id="add-rule" class="secondary">Add rule</button><button type="submit">Publish rules</button></div></form></section>
 <aside class="panel"><h2>Test these rules</h2><p class="hint">Preview unsaved changes without creating a ticket. Leave the mailbox empty for a portal request.</p>
 <form id="sample" class="spaced"><label>Sample mailbox<input type="email" name="mailbox" maxlength="254"></label>
 <label>Sample subject<input name="subject" required maxlength="160"></label><label>Sample product and module${skills.sample}</label><div><button>Preview result</button></div></form>
 <p class="spaced preview" id="result" role="status"></p><div id="skills"></div></aside></div>`;
  skills.settings($("#skills"));
  const form = $("#rules"),
    sample = $("#sample"),
    ordered = $("#ordered"),
    result = $("#result"),
    add = $("#add-rule");
  form.elements.mode.value = stored.enabled ? "on" : "off";
  const version = () =>
    ($("#rule-version").textContent = stored.version
      ? "Published · v" + stored.version
      : "No published rules");
  version();
  let serial = 0;
  const changed = () => {
    serial++;
    result.textContent = "";
    notice();
  };
  form.oninput = sample.oninput = changed;
  function draw(rules) {
    ordered.innerHTML =
      rules
        .map(
          (
            r,
            i,
          ) => `<fieldset class="panel rule spaced"><legend>Rule ${i + 1}</legend>
 <div class="rule-grid">
 <label>Rule name<input name="title" maxlength="100" required value="${h(r.name ?? "")}"></label>
 <label>State<select name="state">${options(["enabled", "disabled"], r.enabled ? "enabled" : "disabled")}</select></label>
 <label>Mailbox equals<input type="email" name="mailbox" maxlength="254" value="${h(r.mailbox ?? "")}" placeholder="Any mailbox"></label>
 <label>Subject contains<input name="contains" maxlength="100" value="${h(r.contains ?? "")}" placeholder="Any subject"></label>
 ${skills.controls(r.specialist)}
 <label>Assign to<select name="assignee"><option value="">Keep owner</option>
 ${r.assignee && !staff.some((m) => m.id === r.assignee) ? `<option value="${h(r.assignee)}" selected>Inactive · replace</option>` : ""}
 ${staff.map((m) => `<option value="${m.id}" ${m.id === r.assignee ? "selected" : ""}>${h(m.name)}</option>`).join("")}</select></label>
 <label>Set priority<select name="priority"><option value="">Keep priority</option>${options(priorities, r.priority)}</select></label></div>
 <div class="row spaced"><button type="button" class="secondary" data-step="-1" ${i === 0 ? "disabled" : ""}>Move up</button><button type="button" class="secondary" data-step="1" ${i === rules.length - 1 ? "disabled" : ""}>Move down</button><button type="button" class="secondary" data-step="0">Remove</button></div></fieldset>`,
        )
        .join("") ||
      "<p class='hint'>No rules. Requests go to manual triage.</p>";
    add.disabled = rules.length >= 20;
  }
  function read() {
    return [...ordered.querySelectorAll("fieldset")].map((row) => {
      const val = (name) =>
        row.querySelector('[name="' + name + '"]').value.trim() || null;
      return {
        ...skills.read(row),
        name: val("title"),
        enabled: val("state") === "enabled",
        mailbox: val("mailbox"),
        contains: val("contains"),
        assignee: val("assignee"),
        priority: val("priority"),
      };
    });
  }
  draw(stored.rules);
  add.onclick = () => {
    changed();
    draw([...read(), { name: "", enabled: true }]);
    ordered.lastElementChild.querySelector("input").focus();
  };
  ordered.onclick = (e) => {
    const step = e.target.dataset.step;
    if (step === undefined) return;
    const index = [...ordered.children].indexOf(e.target.closest("fieldset"));
    const rules = read(),
      [r] = rules.splice(index, 1);
    if (+step) rules.splice(index + Number(step), 0, r);
    changed();
    draw(rules);
    (
      ordered.children[index + Number(step)]?.querySelector("input") ?? add
    ).focus();
  };
  const key = retryKey();
  let busy = false;
  async function submit(e) {
    e.preventDefault();
    if (busy || !form.reportValidity()) return;
    const config = {
      enabled: form.elements.mode.value === "on",
      rules: read(),
    };
    const bad = config.rules.findIndex(
      (r) =>
        !r.name ||
        (r.specialist
          ? !r.specialist.product || !r.specialist.group
          : (!r.contains && !r.mailbox) || (!r.assignee && !r.priority)),
    );
    if (bad >= 0)
      return notice(
        "Rule " + (bad + 1) + " needs a name, condition and action.",
      );
    changed();
    const token = serial;
    busy = true;
    root.inert = true;
    try {
      if (e.target === sample) {
        const input = {
          config,
          sample: {
            mailbox: sample.elements.mailbox.value.trim() || null,
            subject: sample.elements.subject.value,
            ...skills.answers(sample),
          },
        };
        const response = await api(path + "/preview", "POST", input);
        if (token === serial) result.textContent = describe(response, staff);
      } else {
        const body = { version: stored.version, config };
        const response = await api(path, "POST", body, key(body));
        stored.version = response.version;
        version();
        result.textContent = "Published version " + stored.version + ".";
      }
    } catch (err) {
      notice(err.message);
    } finally {
      busy = false;
      root.inert = false;
    }
  }
  form.onsubmit = sample.onsubmit = submit;
}
