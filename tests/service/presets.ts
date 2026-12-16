import { configure } from "./form-fixture.ts";
import { files } from "./documents.ts";
import type { staged } from "./session.ts";
export async function presetDesk(s: Awaited<ReturnType<typeof staged>>) {
  const { admin, config, publish, checked, type_id } = await configure(s);
  const { id, type_id: _, ...field } = checked;
  await publish("fields", {
    id,
    type_id,
    version: config.version,
    field: { ...field, requiredFor: ["resolved"] },
  });
  const { post } = files(s);
  const agent = await s.login("agent");
  const ticket = (
    await post("/v1/me/tickets", await s.login(), {
      subject: "Paper",
      body: "Help",
    })
  ).json().id;
  const path = "/v1/agent/tickets/" + ticket;
  const snippet = {
    name: "Receipt",
    folder: "General",
    body: "Hi {{requester}}, ticket {{number}}.",
  };
  const saved = (
    await post("/v1/agent/snippets", admin, {
      ...snippet,
      scope: "team",
      action: "create",
    })
  ).json();
  const toggle = (enabled: boolean) =>
    post("/v1/admin/presets", admin, { enabled });
  const edit = (data: Record<string, unknown>, cookie = agent, key?: string) =>
    post(path + "/presets", cookie, data, key);
  const actions = {
    priority: "urgent",
    status: "resolved",
    snippet: saved.id,
    answer: { field: id, value: true },
  };
  const create = { action: "create", version: 1, name: "Resolve", actions };
  return {
    admin,
    agent,
    ticket,
    path,
    post,
    snippet,
    saved,
    toggle,
    edit,
    actions,
    create,
  };
}
