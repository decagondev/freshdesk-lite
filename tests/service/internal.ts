import assert from "node:assert/strict";
import { files } from "./documents.ts";
import type { staged } from "./session.ts";
export async function staffDesk(s: Awaited<ReturnType<typeof staged>>) {
  const admin = await s.login("admin"),
    agent = await s.login("agent");
  const { post } = files(s);
  const me = async (cookie: string) =>
    (await s.call("GET", "/v1/me", cookie)).json().id;
  const agentId = await me(agent),
    adminId = await me(admin);
  async function team(name: string, id: string) {
    const data = { name, roster: [{ id, lead: true }] };
    const group = await post("/v1/agent/groups", admin, {
      ...data,
      action: "create",
    });
    assert.equal(group.statusCode, 200, group.body);
    return { ...data, ...group.json() };
  }
  const first = await team("Billing", agentId),
    second = await team("Returns", adminId);
  const read = async (cookie = agent) =>
    (await s.call("GET", "/v1/agent/internal", cookie)).json();
  const write = (
    input: Record<string, unknown>,
    cookie = admin,
    key?: string,
  ) => post("/v1/admin/internal", cookie, input, key);
  const edit = async (input: Record<string, unknown>) => {
    const r = await write(input);
    assert.equal(r.statusCode, 200, r.body);
    return r.json();
  };
  const guide = {
    action: "create",
    title: "Invoice",
    body: "Cobalt marker",
    team: first.id,
  };
  const toggle = (enabled: boolean) => edit({ action: "toggle", enabled });
  const revoke = () =>
    post("/v1/agent/groups", admin, {
      ...first,
      action: "update",
      active: true,
      roster: [{ id: adminId, lead: true }],
    });
  return {
    first,
    second,
    admin,
    agent,
    agentId,
    post,
    read,
    write,
    edit,
    toggle,
    revoke,
    guide,
  };
}
