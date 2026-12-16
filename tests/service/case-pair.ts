import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { files } from "./documents.ts";
import type { TestContext } from "node:test";
import type { CaseTools } from "../../app/server.ts";
import { staged } from "./session.ts";
export function caseStage(t: TestContext, tools: CaseTools) {
  return staged(t, undefined, undefined, undefined, tools);
}
export async function pairDesk(s: Awaited<ReturnType<typeof staged>>) {
  const { post } = files(s);
  const agent = await s.login("agent"),
    admin = await s.login("admin"),
    customer = await s.login();
  const create = async (subject: string, owner = customer) => {
    const item = await post("/v1/me/tickets", owner, {
      subject,
      body: subject + " message",
    });
    assert.equal(item.statusCode, 201, item.body);
    return item.json() as { id: string; number: number };
  };
  const first = await create("Main case"),
    second = await create("Companion case");
  const path = (id: string) => "/v1/agent/tickets/" + id;
  const links = (id: string, cookie = agent) =>
    s.call("GET", path(id) + "/links", cookie);
  const connect = (
    id: string,
    number: number,
    key: string = randomUUID(),
    reason = "Same failure",
    cookie = agent,
  ) =>
    post(path(id) + "/links", cookie, { action: "link", number, reason }, key);
  return {
    first,
    second,
    create,
    agent,
    admin,
    customer,
    path,
    links,
    connect,
  };
}
