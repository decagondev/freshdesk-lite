import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { tx } from "../../app/database.ts";
import { audit } from "../../app/audit.ts";

test("rollback removes both the changed row and event", async (t) => {
  const { db } = await staged(t);
  const {
    rows: [m],
  } = await db.query("SELECT * FROM members WHERE role='agent' LIMIT 1");
  await assert.rejects(
    tx(db, async (c) => {
      await c.query(
        "UPDATE members SET active=false WHERE workspace_id=$1 AND id=$2",
        [m.workspace_id, m.id],
      );
      await audit(
        c,
        randomUUID(),
        m.workspace_id,
        m.id,
        "membership.removed",
        m.id,
      );
      throw Error("cancel change");
    }),
    /cancel change/,
  );
  assert.equal(
    (await db.query("SELECT * FROM members WHERE NOT active")).rowCount,
    0,
  );
  assert.equal((await db.query("SELECT * FROM audit_events")).rowCount, 0);
});

test("only workspace admins see scoped events and diagnostics omit sensitive input", async (t) => {
  const { call, login, records } = await staged(t);
  const url = "/v1/admin/audit";
  const admin = await login("admin");
  const south = await login("admin", "south");
  const data = {
    role: "agent",
    email: "trace@example.org",
    name: "PRIVATE_CONTENT",
  };
  const created = await call("POST", "/v1/admin/members", admin, data, {
    "request-id": "PRIVATE_CONTENT",
  });
  assert.equal(created.statusCode, 201);
  const id = created.headers["x-correlation-id"];
  assert.ok(id);
  const result = (await call("GET", url, admin)).json();
  const evt = result.events.find(
    (e: any) => e.correlation_id === id && e.event === "membership.invited",
  );
  assert.equal(evt.target_id, created.json().id);
  const me = (await call("GET", "/v1/me", admin)).json();
  assert.equal(evt.workspace_id, me.workspace_id);
  assert.equal(evt.actor_id, me.id);
  assert.ok(Date.parse(evt.happened_at) > 0);
  assert.ok(records.some((r) => r.correlation === id && r.status === 201));
  assert.ok(!(await call("GET", url, south)).body.includes(created.json().id));
  for (const role of ["agent", "requester"])
    assert.equal((await call("GET", url, await login(role))).statusCode, 403);
  await call("GET", "/PRIVATE_CONTENT?email=trace@example.org", admin);
  const failure = await call("POST", "/v1/admin/members", admin, data);
  assert.equal(failure.statusCode, 409);
  assert.ok(
    records.some(
      (r) =>
        r.status === 409 &&
        r.correlation === failure.headers["x-correlation-id"],
    ),
  );
  assert.doesNotMatch(
    JSON.stringify([records, result]),
    /@|PRIVATE_CONTENT|desk_session/,
  );
});
