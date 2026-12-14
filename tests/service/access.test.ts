import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
const path = "/v1/admin/staff-access";
test("Scoped access matrix covers led, joined and ungrouped tickets for self, peer and unassigned", async (t) => {
  const { call, db, login } = await staged(t);
  const agent = await login("agent"),
    admin = await login("admin"),
    other = await login("admin", "south");
  const staff = (await call("GET", path, admin)).json()[0];
  const peer = (await call("GET", "/v1/me", admin)).json().id;
  const post = (
    url: string,
    body: Record<string, unknown>,
    cookie = admin,
    token: string = randomUUID(),
  ) => call("POST", url, cookie, body, { "idempotency-key": token });
  const group = async (name: string, lead: boolean) =>
    (
      await post("/v1/agent/groups", {
        action: "create",
        name,
        roster: [
          { id: staff.id, lead },
          { id: peer, lead: false },
        ],
      })
    ).json();
  const a = await group("Managed", true),
    b = await group("Joined", false);
  const tickets = (
    await db.query(
      `INSERT INTO tickets(workspace_id,number,requester_id,subject,group_id,assignee_id)
 SELECT w.id,n,m.id,'Test '||n,CASE WHEN n<=3 THEN $1::uuid WHEN n<=6 THEN $2::uuid END,
 CASE n%3 WHEN 1 THEN $3::uuid WHEN 2 THEN $4::uuid END
 FROM workspaces w JOIN members m ON m.workspace_id=w.id CROSS JOIN generate_series(1,9)n
 WHERE w.slug='north' AND m.role='requester' RETURNING id,number`,
      [a.id, b.id, staff.id, peer],
    )
  ).rows;
  const url = "/v1/agent/tickets";
  const list = async (cookie = agent) =>
    (await call("GET", url, cookie)).json();
  const matrix = JSON.parse(
    readFileSync(
      new URL("../../evals/staff-access.json", import.meta.url),
      "utf8",
    ),
  );
  let version = staff.version;
  assert.equal((await list()).counts.all, 9);
  const outside = (
    await post("/v1/agent/groups", {
      action: "create",
      name: "Elsewhere",
      roster: [{ id: peer, lead: true }],
    })
  ).json();
  for (const { visible, ...policy } of matrix) {
    const body = { ...policy, version, id: staff.id };
    const token = randomUUID();
    assert.equal((await post(path, body, agent)).statusCode, 403);
    assert.equal((await post(path, body, other)).statusCode, 409);
    const result = await post(path, body, admin, token);
    assert.equal(result.statusCode, 200, result.body);
    assert.deepEqual(
      (await post(path, body, admin, token)).json(),
      result.json(),
    );
    assert.equal((await post(path, body)).statusCode, 409);
    version = result.json().version;
    const page = await list();
    const access = (
      await db.query(
        "SELECT staff_can_read(workspace_id,id,$2,$3) AS allowed FROM members WHERE id=$1",
        [staff.id, outside.id, peer],
      )
    ).rows[0];
    assert.equal(
      access.allowed,
      policy.scope === "workspace" ||
        (policy.scope === "lead" && policy.outside),
    );
    assert.deepEqual(
      page.tickets.map((r: { number: number }) => r.number).sort(),
      visible,
    );
    assert.equal(page.counts.all, visible.length);
    const exported = await call("GET", "/v1/agent/export", agent);
    assert.deepEqual(
      exported
        .json()
        .map((r: { number: number }) => r.number)
        .sort(),
      visible,
    );
    for (const ticket of tickets) {
      const detail = await call("GET", url + "/" + ticket.id, agent);
      assert.equal(
        detail.statusCode,
        visible.includes(ticket.number) ? 200 : 404,
        detail.body,
      );
    }
  }
  await post(path, {
    id: staff.id,
    version,
    scope: "lead",
    unassigned: true,
    outside: false,
  });
  const transfer = await post("/v1/agent/groups", {
    action: "update",
    ...a,
    active: true,
    name: "Managed",
    roster: [{ id: peer, lead: false }],
  });
  assert.equal(transfer.statusCode, 200, transfer.body);
  assert.equal((await list()).counts.all, 0);
  assert.equal((await list(admin)).counts.all, 9);
  assert.equal((await list(other)).counts.all, 0);
  const rejected = await call(
    "PATCH",
    url + "/" + tickets[0].id,
    agent,
    { priority: "high" },
    { "if-match": '"1"', "idempotency-key": "blocked" },
  );
  assert.equal(rejected.statusCode, 404);
  assert.equal(
    (await db.query("SELECT * FROM staff_access_changes")).rowCount,
    matrix.length + 1,
  );
});
