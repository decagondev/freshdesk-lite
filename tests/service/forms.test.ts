import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";

test("Defaults and order are local, publication is versioned and retired cases reopen intact", async (t) => {
  const { call, login, db } = await staged(t);
  const admin = await login("admin"),
    other = await login("admin", "south"),
    agent = await login("agent"),
    north = await login(),
    south = await login("requester", "south");
  const headers = (key: string = randomUUID()) => ({ "idempotency-key": key });
  const save = (data: Record<string, unknown>, session = admin, key?: string) =>
    call("POST", "/v1/admin/forms", session, data, headers(key));
  const form = {
    name: "Product",
    position: 20,
    layout: "message-first",
    instructions: "Describe the product",
  };
  const create = { action: "create", version: 0, form };
  assert.equal((await save(create, agent)).statusCode, 403);
  const published = await save(create, admin, "once");
  assert.equal(published.statusCode, 200, published.body);
  assert.deepEqual(
    (await save(create, admin, "once")).json(),
    published.json(),
  );
  assert.equal((await save(create)).statusCode, 409);
  const product = published.json().types[0].id;
  const otherForm = { ...form, name: "Severity", position: 1 };
  const severity = (await save({ ...create, form: otherForm }, other)).json()
    .types[0].id;
  const defaults = { action: "default", id: product, version: 1 };
  assert.equal((await save(defaults, other)).statusCode, 422);
  assert.equal(
    (await save({ ...defaults, id: severity }, other)).json().default_type_id,
    severity,
  );
  assert.equal((await save(defaults)).json().default_type_id, product);
  const more = (await save({ ...create, version: 2, form: otherForm })).json();
  assert.deepEqual(
    more.types.map((t: { name: string }) => t.name),
    ["Severity", "Product"],
  );
  const request = (cookie: string, version?: number) =>
    call(
      "POST",
      "/v1/me/tickets",
      cookie,
      { subject: "Return", body: "Details", form_version: version },
      headers(),
    );
  assert.equal((await request(north, 2)).statusCode, 409);
  const id = (await request(north, 3)).json().id;
  const second = (await request(south)).json().id;
  const view = async (id: string, cookie = agent) =>
    (await call("GET", "/v1/agent/tickets/" + id, cookie)).json();
  assert.equal((await view(second, other)).type_id, severity);
  assert.equal((await view(id)).type_id, product);
  assert.equal((await view(id)).number, 1);
  const retire = {
    action: "update",
    version: 3,
    id: product,
    active: false,
    form,
  };
  assert.equal((await save(retire)).statusCode, 422);
  assert.equal(
    (await save({ ...defaults, version: 3, id: null })).statusCode,
    200,
  );
  assert.equal((await save({ ...retire, version: 4 })).statusCode, 200);
  assert.equal((await save({ ...defaults, version: 5 })).statusCode, 422);
  const simple = (await request(north)).json().id;
  assert.equal((await view(simple)).type_id, null);
  const resolved = await call(
    "PATCH",
    "/v1/agent/tickets/" + id,
    agent,
    { status: "resolved" },
    { ...headers(), "if-match": '"1"' },
  );
  assert.equal(resolved.statusCode, 200);
  await call(
    "POST",
    "/v1/me/tickets/" + id + "/replies",
    north,
    { body: "Again" },
    headers(),
  );
  const old = await view(id);
  assert.equal(old.status, "open");
  assert.equal(old.form_version, 3);
  assert.deepEqual(old.ticket_type, {
    id: product,
    name: "Product",
    active: false,
  });
  assert.equal((await db.query("SELECT * FROM form_revisions")).rowCount, 7);
});
