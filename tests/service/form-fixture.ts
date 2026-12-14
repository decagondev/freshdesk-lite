import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { staged } from "./session.ts";
import type { Definition, Field } from "../../app/fields.ts";
import type { Forms } from "../../app/forms.ts";
export async function configure(
  { call, login }: Awaited<ReturnType<typeof staged>>,
  workspace = "north",
  name = "Product",
  first?: Definition,
) {
  const admin = await login("admin", workspace);
  const publish = async (
    path: string,
    body: Record<string, unknown>,
  ): Promise<Forms> => {
    const res = await call("POST", "/v1/admin/" + path, admin, body, {
      "idempotency-key": randomUUID(),
    });
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  };
  const form = {
    name,
    position: 1,
    layout: "subject-first",
    instructions: "Enter product details.",
  };
  let config = await publish("forms", { action: "create", form, version: 0 });
  const type_id = config.types[0].id;
  config = await publish("forms", {
    action: "default",
    id: type_id,
    version: config.version,
  });
  const add = async (definition: Definition) => {
    config = await publish("fields", {
      version: config.version,
      type_id,
      field: definition,
    });
    return config.fields.find((f) => f.label === definition.label) as Field;
  };
  const common = { active: true, visibility: "public" as const, position: 1 };
  const amount = await add(
    first ?? {
      ...common,
      kind: "number",
      label: "Quantity",
      min: 0,
      max: 10,
    },
  );
  const checked = await add({
    ...common,
    kind: "checkbox",
    label: "Reviewed",
    position: 2,
    visibility: "staff",
  });
  const hidden = await add({
    ...common,
    kind: "text",
    label: "Internal key",
    position: 3,
    visibility: "hidden",
    maxLength: 40,
  });
  return { admin, config, amount, checked, hidden, type_id, publish, add };
}
