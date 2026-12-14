import { test } from "node:test";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";

test("Group revisions protect membership and remove privileges on deactivation", async (t) => {
  const { call, login, db } = await staged(t);
  const admin = await login("admin"),
    south = await login("admin", "south"),
    agent = await login("agent"),
    requester = await login();
  const path = "/v1/agent/groups";
  const get = async (cookie = admin) =>
    (await call("GET", path, cookie)).json();
  const save = (
    body: Record<string, unknown>,
    cookie = admin,
    key: string = randomUUID(),
  ) => call("POST", path, cookie, body, { "idempotency-key": key });
  const { staff } = await get();
  const [{ id }] = staff;
  const lead = { id, lead: true },
    owner = { id: staff[1].id, lead: false };
  const create = { action: "create", name: "Support", roster: [lead] };
  assert.equal((await call("GET", path, requester)).statusCode, 403);
  assert.equal((await save(create, agent)).statusCode, 403);
  assert.equal((await save(create, south)).statusCode, 422);
  assert.equal(
    (await save({ ...create, roster: [lead, lead] })).statusCode,
    422,
  );
  const members = (await call("GET", "/v1/admin/members", admin)).json();
  const maya = members.find((m: { role: string }) => m.role === "requester");
  assert.equal(
    (await save({ ...create, roster: [{ id: maya.id, lead: false }] }))
      .statusCode,
    422,
  );
  const created = await save(create, admin, "once");
  assert.equal(created.statusCode, 200, created.body);
  assert.deepEqual((await save(create, admin, "once")).json(), created.json());
  assert.equal((await save({ ...create, name: "SUPPORT" })).statusCode, 409);
  assert.deepEqual((await get(south)).groups, []);
  assert.equal((await get(agent)).groups.length, 1);
  const edit = {
    ...create,
    ...created.json(),
    action: "update",
    active: true,
    roster: [lead, owner],
  };
  assert.equal((await save(edit, south)).statusCode, 422);
  assert.equal((await save({ ...edit, roster: [] }, south)).statusCode, 409);
  assert.equal(
    (await save({ ...edit, name: "Changed" }, agent)).statusCode,
    403,
  );
  assert.equal(
    (await save({ ...edit, roster: [owner] }, agent)).statusCode,
    403,
  );
  const update = await save(edit, agent);
  assert.equal(update.statusCode, 200, update.body);
  assert.equal((await save(edit)).statusCode, 409);
  const retire = { ...edit, ...update.json(), active: false, name: "Help" };
  assert.equal((await save(retire)).statusCode, 200);
  assert.deepEqual((await get(agent)).groups, []);
  const old = (await get()).groups[0];
  assert.deepEqual(
    old.history.map((h: { name: string }) => h.name),
    ["Help", "Support", "Support"],
  );
  assert.equal(
    (await call("DELETE", "/v1/admin/members/" + id, admin)).statusCode,
    204,
  );
  const current = (await get()).groups[0];
  assert.equal(current.version, 4);
  assert.deepEqual(current.roster, [owner]);
  assert.equal((await save({ ...edit, version: 4 })).statusCode, 422);
  const reinvite = await call("POST", "/v1/admin/members", admin, {
    name: "Alex",
    email: "agent@north.example",
    role: "agent",
  });
  assert.equal(reinvite.statusCode, 201);
  assert.equal(
    (await save({ ...retire, active: true, version: old.version })).statusCode,
    409,
  );
  assert.equal(
    (
      await save({
        ...retire,
        active: true,
        version: 4,
        roster: current.roster,
      })
    ).statusCode,
    200,
  );
  assert.deepEqual((await get(await login("agent"))).groups, []);
  assert.equal((await db.query("SELECT * FROM group_revisions")).rowCount, 5);
});
