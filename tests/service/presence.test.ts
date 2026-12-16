import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { staffDesk } from "./internal.ts";
test("presence expires on server time and removes a revoked colleague immediately", async (t) => {
  let now = 100;
  const s = await staged(t, undefined, undefined, () => now);
  const { post, admin, agent, agentId, first, revoke } = await staffDesk(s);
  const user = await s.login();
  const ticket = (
    await post("/v1/me/tickets", user, { subject: "Question", body: "Hello" })
  ).json().id;
  const path = "/v1/agent/tickets/" + ticket;
  const toggle = (enabled: boolean, cookie = admin) =>
    post("/v1/admin/presence", cookie, { enabled });
  const a = randomUUID(),
    b = randomUUID(),
    viewer = randomUUID();
  const ping = (
    cookie: string,
    tab: string,
    sequence: number,
    state = "viewing",
    extra = {},
  ) =>
    s.call("POST", path + "/presence", cookie, {
      tab,
      sequence,
      state,
      ...extra,
    });
  const watch = async () => (await ping(admin, viewer, ++now)).json().peers;
  assert.equal((await ping(agent, a, 1)).statusCode, 404);
  assert.equal((await toggle(true, user)).statusCode, 403);
  await toggle(true);
  assert.equal((await ping(user, a, 1)).statusCode, 403);
  assert.equal(
    (await ping(await s.login("admin", "south"), a, 1)).statusCode,
    404,
  );
  assert.equal(
    (await ping(agent, a, 1, "composing", { body: "Do not share" })).statusCode,
    400,
  );
  await ping(agent, a, 1);
  await ping(agent, b, 2, "composing");
  await ping(agent, b, 1);
  assert.deepEqual(await watch(), [{ name: "Alex", state: "composing" }]);
  await ping(agent, b, 3, "away");
  assert.deepEqual(await watch(), [{ name: "Alex", state: "viewing" }]);
  now += 17000;
  await ping(agent, a, 1);
  now += 1001;
  assert.deepEqual(await watch(), []);
  await ping(agent, a, 2);
  assert.deepEqual(await watch(), [{ name: "Alex", state: "viewing" }]);
  const assign = await s.call(
    "PATCH",
    path,
    admin,
    { group_id: first.id },
    { "idempotency-key": "group", "if-match": '"1"' },
  );
  assert.equal(assign.statusCode, 200, assign.body);
  assert.equal(
    (
      await post("/v1/admin/staff-access", admin, {
        id: agentId,
        version: 1,
        scope: "restricted",
        unassigned: true,
        outside: false,
      })
    ).statusCode,
    200,
  );
  assert.equal((await ping(agent, a, 3)).statusCode, 200);
  assert.equal((await revoke()).statusCode, 200);
  assert.deepEqual(await watch(), []);
  assert.equal((await ping(agent, a, 4)).statusCode, 404);
  await toggle(false);
  assert.equal((await ping(admin, viewer, 99999)).statusCode, 404);
  assert.equal((await s.call("GET", path, admin)).json().version, 2);
  assert.equal((await s.db.query("SELECT * FROM messages")).rowCount, 1);
});
