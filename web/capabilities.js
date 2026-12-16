import { api, bind, h, retryKey, field } from "./common.js";
export function capabilityEditor(data) {
  const paths = [],
    targets = [];
  for (const group of data.groups)
    for (const skill of group.skills)
      targets.push({
        group: group.id,
        skill,
        label: group.name + " · " + skill,
      });
  for (const root of data.fields.filter((f) => !f.parent_id)) {
    const type = data.types.find((t) => t.id === root.type_id);
    for (const item of root.options.filter((o) => !o.retired)) {
      const product = { field: root.id, key: item.key };
      const label = [type.name, root.label, item.label].join(" · ");
      paths.push({ label, product });
      for (const child of data.fields.filter((f) => f.parent_id === root.id))
        for (const o of child.options.filter(
          (o) => !o.retired && o.parent === item.key,
        )) {
          paths.push({
            label: label + " · " + child.label + " · " + o.label,
            product,
            module: { field: child.id, key: o.key },
          });
        }
    }
  }
  const select = (name, items, idx = -1, old = null) =>
    `<select name="${name}"><option value="">None</option>${idx < 0 && old ? `<option selected value="${h(JSON.stringify(old))}">Unavailable · replace</option>` : ""}${items.map(({ label, ...value }, i) => `<option value="${h(JSON.stringify(value))}" ${idx === i ? "selected" : ""}>${h(label)}</option>`).join("")}</select>`;
  const option = (a, b) => a?.key === b?.key && a?.field === b?.field;
  function controls(s) {
    const selected = paths.findIndex(
      (p) => option(p.product, s?.product) && option(p.module, s?.module),
    );
    const target = targets.findIndex(
      (t) => t.group === s?.group && t.skill === s?.skill,
    );
    return `<label>Product and module${select("match", paths, selected, s?.product && { product: s.product, module: s.module })}</label>
 <label>Specialist group and skill${select("specialist", targets, target, s?.group && { group: s.group, skill: s.skill })}</label>`;
  }
  function read(row) {
    const match = row.querySelector("[name=match]").value,
      target = row.querySelector("[name=specialist]").value;
    if (!match && !target) return {};
    return {
      specialist: {
        ...JSON.parse(match || "{}"),
        ...JSON.parse(target || "{}"),
      },
    };
  }
  function answers(form) {
    const raw = field(form, "example").value;
    if (!raw) return {};
    const { product, module } = JSON.parse(raw);
    return {
      answers: {
        [product.field]: product.key,
        ...(module ? { [module.field]: module.key } : {}),
      },
    };
  }
  function settings(host) {
    host.innerHTML = `<h2>Team capabilities</h2>
 <p>Use up to 20 comma-separated skill codes with letters, digits, hyphens or underscores. Start with a letter. Saving reloads published rules. Publish any pending rule edits first.</p>
 <p>A specialist rule needs both a product path and a group skill. Leave the owner empty to prefer an eligible lead, then the first eligible member by ID. An unavailable match stops for manual triage.</p>
 ${data.groups.length ? `<form><label>Capability group<select name="group">${data.groups.map((g) => `<option value="${g.id}">${h(g.name)}</option>`).join("")}</select></label><label>Skill codes<input name="skills" maxlength="820"></label><button>Save skills</button></form>` : "<p>Create a support group to add skills.</p>"}`;
    const form = host.querySelector("form");
    if (!form) return;
    const group = field(form, "group"),
      chosen = () => data.groups.find((g) => g.id === group.value),
      key = retryKey();
    group.onchange = () =>
      (field(form, "skills").value = chosen().skills.join(", "));
    group.onchange();
    bind(form, async ({ group, skills }) => {
      const body = {
        group,
        version: chosen().version,
        skills: skills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };
      await api("admin/capabilities", "POST", body, key(body));
      location.reload();
    });
  }
  return {
    read,
    settings,
    controls,
    answers,
    sample: select("example", paths),
  };
}
