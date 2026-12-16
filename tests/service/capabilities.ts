import type { staged } from "./session.ts";
import { configure } from "./form-fixture.ts";
import { product } from "./tree-fixture.ts";
import { files } from "./documents.ts";
export async function skillDesk(s: Awaited<ReturnType<typeof staged>>) {
  const setup = await configure(s, "north", "Support", product);
  const { admin, type_id, amount } = setup;
  const module = {
    ...product,
    label: "Module",
    position: 4,
    parent_id: amount.id,
    options: [
      { parent: "desk", key: "editor", label: "Editor" },
      { parent: "mobile", key: "map", label: "Map" },
    ],
  };
  const child = await setup.add(module);
  const config = (await s.call("GET", "/v1/admin/forms", admin)).json();
  const agent = await s.login("agent"),
    user = await s.login(),
    { post } = files(s);
  const staff = (await s.call("GET", "/v1/me", agent)).json();
  const group = (
    await post("/v1/agent/groups", admin, {
      action: "create",
      name: "Editors",
      roster: [{ id: staff.id, lead: true }],
    })
  ).json().id;
  const save = (skills: string[], version = 0, who = admin) =>
    post("/v1/admin/capabilities", who, { group, skills, version });
  const specialist = {
    product: { field: amount.id, key: "desk" },
    module: { field: child.id, key: "editor" },
    group,
    skill: "layout",
  };
  const rule = {
    enabled: true,
    name: "Layout",
    priority: "high",
    assignee: null,
    mailbox: null,
    contains: null,
    specialist,
  };
  const broad = {
    enabled: true,
    name: "General",
    priority: "low",
    assignee: null,
    mailbox: null,
    contains: "Page",
  };
  const rules = [rule, broad];
  const answers = { [amount.id]: "desk", [child.id]: "editor" };
  const sample = { subject: "Page", mailbox: null, answers };
  const preview = async () =>
    (
      await post("/v1/admin/routing/preview", admin, {
        config: { enabled: true, rules },
        sample,
      })
    ).json();
  const create = async (key?: string, values = answers) =>
    post(
      "/v1/me/tickets",
      user,
      {
        subject: sample.subject,
        body: "Help",
        type_id,
        form_version: config.version,
        answers: values,
      },
      key,
    );
  return {
    ...setup,
    config,
    post,
    user,
    agent,
    staff,
    group,
    specialist,
    save,
    rule,
    rules,
    answers,
    preview,
    create,
    module,
    child,
  };
}
