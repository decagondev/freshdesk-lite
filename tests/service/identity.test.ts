import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";

const members = "/v1/admin/members";
test("roles and membership lists are scoped to the selected workspace", async (t) => {
  const { call, login, mailbox } = await staged(t);
  assert.equal((await call("GET", "/v1/me")).statusCode, 401);
  for (const ws of ["north", "south"]) {
    for (const role of ["agent", "requester", "admin"]) {
      const session = await login(role, ws);
      const me = (await call("GET", "/v1/me", session)).json();
      assert.equal(me.role, role);
      assert.equal(me.workspace, ws);
      const response = await call("GET", members, session);
      assert.equal(response.statusCode, role === "admin" ? 200 : 403);
      if (role === "admin") {
        assert.equal(response.json().length, 3);
        for (const row of response.json())
          assert.ok(row.email.endsWith("@" + ws + ".example"));
      } else
        assert.equal(
          (await call("POST", members, session, {})).statusCode,
          403,
        );
    }
  }
  const before = mailbox.length;
  const result = await call("POST", "/v1/login", "", {
    email: "agent@south.example",
    workspace: "north",
  });
  assert.equal(result.statusCode, 202);
  assert.equal(mailbox.length, before);
});

test("invite, revoke during an active session, and re-invite without restoring old access", async (t) => {
  const { login, call, mailbox } = await staged(t);
  const admin = await login("admin");
  const foreign = await login("admin", "south");
  const data = { role: "agent", name: "Taylor", email: "taylor@example.org" };
  const created = await call("POST", members, admin, data);
  assert.equal(created.statusCode, 201);
  const url = members + "/" + created.json().id;
  const invite = mailbox.at(-1)!;
  const session = await login("agent", "north", data.email);
  const other = await call("DELETE", url, foreign);
  assert.equal(other.statusCode, 404);
  assert.deepEqual(
    other.json(),
    (await call("DELETE", members + "/" + randomUUID(), foreign)).json(),
  );
  assert.equal((await call("GET", "/v1/me", session)).statusCode, 200);
  assert.equal((await call("DELETE", url, admin)).statusCode, 204);
  assert.equal((await call("GET", "/v1/me", session)).statusCode, 401);
  assert.equal((await call("POST", members, admin, data)).statusCode, 201);
  assert.equal((await call("GET", "/v1/me", session)).statusCode, 401);
  assert.equal((await call("POST", "/v1/verify", "", invite)).statusCode, 401);
});
test("login codes are single use, expire, and logout ends access", async (t) => {
  const { login, call, mailbox, db } = await staged(t);
  const session = await login();
  assert.equal(
    (await call("POST", "/v1/verify", "", mailbox[0])).statusCode,
    401,
  );
  assert.equal(
    (
      await call(
        "POST",
        "/v1/logout",
        session,
        {},
        { origin: "http://localhost:7000" },
      )
    ).statusCode,
    403,
  );
  assert.equal((await call("POST", "/v1/logout", session)).statusCode, 204);
  assert.equal((await call("GET", "/v1/me", session)).statusCode, 401);
  await call("POST", "/v1/login", "", {
    workspace: "north",
    email: "agent@north.example",
  });
  await db.query(
    "UPDATE login_challenges SET expires_at=now()-interval '1 second'",
  );
  assert.equal(
    (await call("POST", "/v1/verify", "", mailbox.at(-1))).statusCode,
    401,
  );
});
test("bound login delivery volume per request source", async (t) => {
  const { call } = await staged(t);
  const input = { workspace: "north", email: "agent@north.example" };
  for (let i = 0; i < 30; i++)
    assert.equal((await call("POST", "/v1/login", "", input)).statusCode, 202);
  assert.equal((await call("POST", "/v1/login", "", input)).statusCode, 429);
});
