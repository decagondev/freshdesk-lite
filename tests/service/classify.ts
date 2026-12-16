import { strict as assert } from "node:assert";
import { files } from "./documents.ts";
import { configure } from "./form-fixture.ts";
import { product } from "./tree-fixture.ts";
import type { staged } from "./session.ts";
export async function classifyDesk(s: Awaited<ReturnType<typeof staged>>) {
  const field = {
    ...product,
    options: [
      ...product.options,
      { key: "legacy", label: "Legacy", retired: true },
    ],
  };
  const setup = await configure(s, "north", "Support", field);
  const privateField = await setup.add({
    ...product,
    label: "Notes",
    visibility: "hidden",
    options: [{ key: "staff", label: "Staff marker" }],
  });
  const { admin, type_id, amount } = setup;
  const agent = await s.login("agent"),
    customer = await s.login();
  const { post } = files(s);
  const config = (await s.call("GET", "/v1/admin/forms", admin)).json();
  const create = async (body: string) => {
    const result = await post("/v1/me/tickets", customer, {
      subject: "Support",
      body,
      type_id,
      form_version: config.version,
    });
    assert.equal(result.statusCode, 201, result.body);
    return "/v1/agent/tickets/" + result.json().id;
  };
  const preview = (path: string, version = 1, cookie = agent) =>
    post(path + "/classification", cookie, { action: "preview", version });
  const toggle = (enabled: boolean) =>
    post("/v1/admin/classification", admin, { enabled });
  return {
    ...setup,
    config,
    agent,
    customer,
    post,
    create,
    preview,
    toggle,
    field,
    privateField,
    productId: amount.id,
  };
}
