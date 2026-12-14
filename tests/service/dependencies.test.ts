import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { tree, product } from "./tree-fixture.ts";
test("Choice paths are bounded, scoped, validated as a whole and cleared atomically", async (t) => {
  const s = await staged(t);
  const {
    config,
    amount,
    second,
    third,
    admin,
    publish,
    type_id,
    area,
    module,
  } = await tree(s);
  const { call, login, db } = s;
  const agent = await login("agent"),
    customer = await login(),
    south = await login("admin", "south");
  const key = () => ({ "idempotency-key": randomUUID() });
  const version = config.version;
  const fields = "/v1/admin/fields";
  const invalid = async (field: unknown, id?: string) => {
    const res = await call(
      "POST",
      fields,
      admin,
      { field, id, version, type_id },
      key(),
    );
    assert.equal(res.statusCode, 422, res.body);
  };
  await invalid({
    ...area,
    label: "Depth",
    parent_id: third.id,
    options: [{ key: "leaf", label: "Another", parent: "open" }],
  });
  await invalid({ ...product, parent_id: third.id }, amount.id);
  await invalid(
    {
      ...module,
      options: [{ key: "new", label: "Unknown", parent: "absent" }],
    },
    second.id,
  );
  await invalid({ ...product, visibility: "staff" }, amount.id);
  await invalid({ ...product, active: false }, amount.id);
  await invalid(
    {
      ...product,
      options: [{ ...product.options[0], retired: true }, product.options[1]],
    },
    amount.id,
  );
  const attempt = { field: area, version, type_id, id: third.id };
  assert.equal(
    (await call("POST", fields, agent, attempt, key())).statusCode,
    403,
  );
  assert.equal(
    (await call("POST", fields, south, { ...attempt, version: 0 }, key()))
      .statusCode,
    422,
  );
  const values = {
    [amount.id]: "desk",
    [second.id]: "editor",
    [third.id]: "print",
  };
  const create = (answers: Record<string, string>, form_version = version) =>
    call(
      "POST",
      "/v1/me/tickets",
      customer,
      { subject: "Paper", body: "Details", answers, type_id, form_version },
      key(),
    );
  for (const bad of [
    { [second.id]: "map" },
    { ...values, [amount.id]: "mobile" },
    { ...values, [third.id]: "layers" },
  ]) {
    assert.equal((await create(bad)).statusCode, 422);
  }
  const created = await create(values);
  assert.equal(created.statusCode, 201, created.body);
  const ticket = created.json().id;
  const path = "/v1/agent/tickets/" + ticket;
  const patch = (answers: Record<string, string>, token = key()) =>
    call(
      "PATCH",
      path,
      agent,
      { answers, form_version: version },
      { ...token, "if-match": '"1"' },
    );
  assert.equal(
    (await patch({ [amount.id]: "mobile", [second.id]: "editor" })).statusCode,
    422,
  );
  const headers = key();
  for (let n = 0; n < 2; n++) {
    const r = await patch({ [amount.id]: "mobile" }, headers);
    assert.equal(r.statusCode, 200, r.body);
  }
  const history = (await call("GET", path, agent)).json();
  assert.equal(history.answer_history.length, 6);
  assert.equal(history.version, 2);
  assert.equal(
    (
      await db.query("SELECT * FROM ticket_answers WHERE ticket_id=$1", [
        ticket,
      ])
    ).rowCount,
    1,
  );
  await invalid(
    { ...area, options: area.options.filter((o) => o.key !== "print") },
    third.id,
  );
  const original = (await create(values)).json().id;
  await invalid(
    { ...area, options: area.options.map((o) => ({ ...o, parent: "map" })) },
    third.id,
  );
  const current = await publish("fields", {
    ...attempt,
    field: {
      ...area,
      options: area.options.map((o) => ({ ...o, retired: o.key === "print" })),
    },
  });
  assert.equal((await create(values)).statusCode, 409);
  assert.equal((await create(values, current.version)).statusCode, 422);
  const form = (await call("GET", "/v1/me/form", customer)).json();
  assert.ok(!JSON.stringify(form).includes("Printing"));
  assert.equal(
    (await call("GET", "/v1/me/tickets/" + original, customer))
      .json()
      .form.answers.at(-1).value,
    "Printing",
  );
  const required = await publish("fields", {
    ...attempt,
    version: current.version,
    field: {
      ...area,
      requiredFor: ["resolved"],
      options: area.options.map((o) => ({ ...o, retired: o.key === "layers" })),
    },
  });
  const go = (id: string, answers: Record<string, string | null>) =>
    call(
      "PATCH",
      "/v1/agent/tickets/" + id,
      agent,
      { answers, status: "resolved", form_version: required.version },
      { ...key(), "if-match": '"1"' },
    );
  assert.equal((await go(original, { [third.id]: null })).statusCode, 422);
  assert.equal(
    (await go(original, { [amount.id]: "mobile", [second.id]: "map" }))
      .statusCode,
    200,
  );
  const other = await publish("forms", {
    action: "create",
    version: required.version,
    form: {
      name: "Other",
      layout: "subject-first",
      position: 2,
      instructions: "",
    },
  });
  const cross = await call(
    "POST",
    fields,
    admin,
    { type_id: other.types[1].id, field: module, version: other.version },
    key(),
  );
  assert.equal(cross.statusCode, 422);
});
