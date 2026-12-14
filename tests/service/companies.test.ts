import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
const key = () => ({ "idempotency-key": randomUUID() });
test("company assignment is copied on intake and changing a ticket never grants portal access", async (t) => {
  const { login, call, db } = await staged(t);
  const staff = await login("agent"),
    south = await login("agent", "south"),
    customer = await login();
  const path = "/v1/agent/companies";
  const save = (payload: object, user = staff, headers = key()) =>
    call("POST", path, user, { ...payload }, headers);
  const create = { action: "create", name: "Lime Labs" };
  const retry = key();
  const a = (await save(create, staff, retry)).json();
  assert.ok(a.id);
  assert.deepEqual((await save(create, staff, retry)).json(), a);
  assert.equal((await save({ ...create, name: "lime labs" })).statusCode, 409);
  const b = (await save({ ...create, name: "Maple" })).json();
  const foreign = (await save(create, south)).json();
  assert.equal((await call("GET", path, customer)).statusCode, 403);
  assert.equal((await save(create, customer)).statusCode, 403);
  const rename = { action: "rename", ...b, name: "Maple Works" };
  assert.equal((await save(rename)).statusCode, 200);
  assert.equal((await save(rename)).statusCode, 409);
  const member = (await call("GET", "/v1/me", customer)).json().id;
  const {
    rows: [person],
  } = await db.query("SELECT id,version FROM contacts WHERE author_id=$1", [
    member,
  ]);
  const associate = (company: string, version: number) =>
    save({ id: person.id, version, company, action: "associate" });
  assert.equal((await associate(foreign.id, 1)).statusCode, 422);
  assert.equal((await associate(a.id, 1)).statusCode, 200);
  const submit = async () =>
    (
      await call(
        "POST",
        "/v1/me/tickets",
        customer,
        { subject: "Example", body: "Question" },
        key(),
      )
    ).json().id;
  const first = await submit();
  assert.equal((await associate(b.id, 1)).statusCode, 409);
  assert.equal((await associate(b.id, 2)).statusCode, 200);
  const second = await submit();
  const read = async (id: string) =>
    (await call("GET", "/v1/agent/tickets/" + id, staff)).json();
  assert.equal((await read(first)).company_id, a.id);
  assert.equal((await read(second)).company_id, b.id);
  const patch = (company_id: string) =>
    call(
      "PATCH",
      "/v1/agent/tickets/" + first,
      staff,
      { company_id },
      { ...key(), "if-match": '"1"' },
    );
  assert.equal((await patch(foreign.id)).statusCode, 422);
  assert.equal((await patch(b.id)).statusCode, 200);
  const changed = await read(first);
  assert.equal(changed.company_id, b.id);
  assert.equal(changed.changes[0].before.company_id, a.id);
  const email = "peer@north.example";
  const admin = await login("admin");
  const peer = (
    await call("POST", "/v1/admin/members", admin, {
      email,
      name: "Peer",
      role: "requester",
    })
  ).json();
  const {
    rows: [other],
  } = await db.query("SELECT id,version FROM contacts WHERE author_id=$1", [
    peer.id,
  ]);
  assert.equal(
    (await save({ action: "associate", ...other, company: b.id })).statusCode,
    200,
  );
  const url = "/v1/me/tickets/" + first;
  assert.equal(
    (await call("GET", url, await login("requester", "north", email)))
      .statusCode,
    404,
  );
  assert.doesNotMatch(
    (await call("GET", url, customer)).body,
    /company|Maple Works/,
  );
});
