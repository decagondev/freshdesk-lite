import { test } from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { configure } from "./form-fixture.ts";

test("Only published public fields enter the portal and visibility is rechecked after submission", async (t) => {
  const s = await staged(t);
  const { call, login } = s;
  const { admin, amount, checked, hidden, type_id, publish, config } =
    await configure(s);
  const south = await configure(s, "south");
  const requester = await login();
  const available = await call("GET", "/v1/me/form", requester);
  assert.equal((await call("GET", "/v1/me/form", admin)).statusCode, 403);
  assert.deepEqual(
    available.json().types[0].fields.map((f: { id: string }) => f.id),
    [amount.id],
  );
  for (const data of [
    available.body,
    (await call("GET", "/", requester)).body,
  ]) {
    assert.doesNotMatch(data, /Reviewed|Internal key|requiredFor/);
    for (const f of [checked, hidden, south.amount])
      assert.ok(!data.includes(f.id));
  }
  const draft = {
    subject: "Request",
    body: "Help",
    type_id,
    form_version: config.version,
  };
  const send = (answers: Record<string, unknown>, type = type_id) =>
    call(
      "POST",
      "/v1/me/tickets",
      requester,
      { ...draft, type_id: type, answers },
      { "idempotency-key": "submit" },
    );
  for (const id of [checked.id, hidden.id, south.amount.id])
    assert.equal((await send({ [id]: false })).statusCode, 422);
  assert.equal((await send({}, south.type_id)).statusCode, 422);
  const result = await send({ [amount.id]: 0 });
  assert.equal(result.statusCode, 201, result.body);
  assert.deepEqual((await send({ [amount.id]: 0 })).json(), result.json());
  const id = result.json().id,
    path = "/v1/me/tickets/" + id;
  const staff = await call(
    "PATCH",
    "/v1/agent/tickets/" + id,
    admin,
    { answers: { [checked.id]: true }, form_version: config.version },
    { "idempotency-key": "check", "if-match": '"1"' },
  );
  assert.equal(staff.statusCode, 200);
  const read = await call("GET", path, requester);
  assert.deepEqual(read.json().form, {
    name: "Product",
    answers: [{ label: "Quantity", value: 0 }],
  });
  assert.doesNotMatch(read.body, /Reviewed|Internal key|answer_history/);
  assert.equal(
    (await call("GET", path, await login("requester", "south"))).statusCode,
    404,
  );
  const { id: field, type_id: _, ...definition } = amount;
  await publish("fields", {
    id: field,
    type_id,
    version: config.version,
    field: { ...definition, visibility: "staff" },
  });
  assert.doesNotMatch((await call("GET", path, requester)).body, /Quantity/);
  assert.doesNotMatch(
    (await call("GET", "/v1/me/form", requester)).body,
    /Quantity/,
  );
});
