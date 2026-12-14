import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { integration } from "./client.ts";
test("service credentials appear once and enforce workspace, permission, rotation, revocation and expiry", async (t) => {
  const s = await staged(t);
  const { login, call, db } = s;
  const { path, manage, issue, request } = integration(s);
  const admin = await login("admin"),
    staff = await login("agent"),
    other = await login("admin", "south");
  const input = {
    action: "issue",
    label: "Report",
    days: 1,
    scopes: ["read"],
    group_id: null,
  };
  assert.equal((await manage(staff, input)).statusCode, 403);
  assert.equal((await manage(admin, { ...input, days: 91 })).statusCode, 400);
  const create = () => manage(admin, input, "once");
  const results = await Promise.all([create(), create()]);
  assert.ok(results.every((r) => r.statusCode === 200));
  const credentials = results.map((r) => r.json().credential).filter(Boolean);
  assert.equal(credentials.length, 1);
  const original = credentials[0],
    id = results[0].json().id;
  assert.equal((await request(original, "access/read")).statusCode, 200);
  assert.equal((await request(original, "access/note")).statusCode, 403);
  assert.equal((await request(original, "access/reply")).statusCode, 403);
  assert.equal(
    (await request(original, "access/read", "south")).statusCode,
    401,
  );
  assert.equal(
    (await call("GET", "/v1/service/north/access/read", admin)).statusCode,
    401,
  );
  assert.equal((await call("GET", path, other)).json().clients.length, 0);
  const rotation = { action: "rotate", id, days: 2, version: 1 };
  assert.equal((await manage(other, rotation)).statusCode, 409);
  const rotate = () => manage(admin, rotation, "rotate");
  const replacement = (await rotate()).json().credential;
  assert.ok(replacement && replacement !== original);
  assert.equal(Boolean((await rotate()).json().credential), false);
  assert.equal((await request(original, "access/read")).statusCode, 401);
  assert.equal((await request(replacement, "access/read")).statusCode, 200);
  const list = await call("GET", path, admin);
  assert.equal(Number(list.json().clients[0].uses), 2);
  assert.ok(list.json().clients[0].last_used_at);
  assert.equal(
    (await manage(admin, { action: "revoke", id, version: 2 })).statusCode,
    200,
  );
  assert.equal((await request(replacement, "access/read")).statusCode, 401);
  assert.equal(
    (await manage(admin, { ...rotation, version: 3 })).statusCode,
    409,
  );
  const scoped = await issue(other, ["note"]);
  assert.equal(
    (await request(scoped.credential, "access/note", "south")).statusCode,
    200,
  );
  assert.equal(
    (await request(scoped.credential, "access/read", "south")).statusCode,
    403,
  );
  await db.query(
    "UPDATE integration_clients SET expires_at=now()-interval '1 second' WHERE id=$1",
    [scoped.id],
  );
  assert.equal(
    (await request(scoped.credential, "access/note", "south")).statusCode,
    401,
  );
  const output = [list.body, JSON.stringify(s.records)];
  for (const table of ["integration_clients", "receipts", "audit_events"]) {
    output.push(
      JSON.stringify((await db.query("SELECT * FROM " + table)).rows),
    );
  }
  assert.ok(!output.join("").includes("desk_local_"));
});
test("a client scoped to a team stops when the team is retired", async (t) => {
  const s = await staged(t);
  const { issue, request } = integration(s);
  const admin = await s.login("admin");
  const peer = (await s.call("GET", "/v1/me", admin)).json().id;
  const team = await s.call(
    "POST",
    "/v1/agent/groups",
    admin,
    {
      action: "create",
      name: "Inbox team",
      roster: [{ id: peer, lead: true }],
    },
    { "idempotency-key": "group" },
  );
  const client = await issue(admin, ["reply"], team.json().id);
  assert.equal(
    (await request(client.credential, "access/reply")).statusCode,
    200,
  );
  await s.db.query("UPDATE support_groups SET active=false WHERE id=$1", [
    team.json().id,
  ]);
  assert.equal(
    (await request(client.credential, "access/reply")).statusCode,
    401,
  );
});
