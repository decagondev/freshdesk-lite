import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { configure } from "./form-fixture.ts";

test("Personal views recheck group membership and retired definitions on every page", async (t) => {
  const s = await staged(t);
  const { call, login, db } = s;
  const { admin, type_id } = await configure(s);
  const agent = await login("agent"),
    other = await login("agent", "south");
  const who = (await call("GET", "/v1/me", agent)).json();
  const post = (
    path: string,
    data: Record<string, unknown>,
    user = admin,
    token: string = randomUUID(),
  ) => call("POST", "/v1/" + path, user, data, { "idempotency-key": token });
  const team = { name: "Team", roster: [{ id: who.id, lead: false }] };
  const group = (
    await post("agent/groups", { action: "create", ...team })
  ).json();
  const status = (
    await post("admin/statuses", {
      action: "create",
      state: "pending",
      label: "Hold",
    })
  ).json();
  const w = (
    await db.query("SELECT workspace_id FROM members WHERE id=$1", [who.id])
  ).rows[0].workspace_id;
  const tag = (
    await db.query(
      "INSERT INTO workspace_tags(workspace_id,label,normalized) VALUES($1,'Parts','parts') RETURNING id",
      [w],
    )
  ).rows[0].id;
  await db.query(
    `INSERT INTO tickets(workspace_id,requester_id,number,subject,status,status_id,status_version,status_label,type_id,priority,group_id,updated_at)
 SELECT workspace_id,id,n,'Screen','pending',$2,1,'Hold',$3,CASE WHEN n=28 THEN 'low' ELSE 'urgent' END,$4,'2026-01-01 00:00:00+00' FROM members CROSS JOIN generate_series(1,28)n WHERE workspace_id=$1 AND role='requester'`,
    [w, status.id, type_id, group.id],
  );
  await db.query(
    "INSERT INTO ticket_tags(workspace_id,ticket_id,tag_id) SELECT workspace_id,id,$2 FROM tickets WHERE workspace_id=$1 AND number<>27",
    [w, tag],
  );
  const filters = {
    group: group.id,
    tag,
    type: type_id,
    status: status.id,
    queue: "unassigned",
    priority: "urgent",
    q: "screen",
  };
  const body = { action: "save", name: "Parts", filters };
  const saved = await post("agent/views", body, agent, "save");
  assert.equal(saved.statusCode, 200, saved.body);
  assert.deepEqual(
    (await post("agent/views", body, agent, "save")).json(),
    saved.json(),
  );
  assert.equal((await post("agent/views", body, agent)).statusCode, 409);
  assert.equal((await post("agent/views", body, other)).statusCode, 422);
  assert.equal(
    (
      await post(
        "agent/views",
        { ...body, filters: { ...filters, raw: "x" } },
        agent,
      )
    ).statusCode,
    400,
  );
  const url = "/v1/agent/tickets?view=" + saved.json().id;
  const read = async (suffix = "") =>
    (await call("GET", url + suffix, agent)).json();
  for (const user of [admin, other])
    assert.equal((await call("GET", url, user)).statusCode, 404);
  const first = await read();
  assert.equal(first.selected.name, "Parts");
  assert.deepEqual(first.counts, { all: 26, mine: 0, unassigned: 26 });
  const cursor = "&before=" + first.next;
  const second = await read(cursor);
  assert.deepEqual(second, await read(cursor));
  assert.equal(
    new Set([...first.tickets, ...second.tickets].map((x) => x.id)).size,
    26,
  );
  const update = { action: "update", ...team, ...group, active: true };
  assert.equal(
    (await post("agent/groups", { ...update, roster: [] })).statusCode,
    200,
  );
  const revoked = await read(cursor);
  assert.match(revoked.warning, /member/);
  assert.equal(revoked.counts.all, 0);
  assert.equal(revoked.tickets.length, 0);
  await post("agent/groups", { ...update, version: 2 });
  assert.equal((await read()).counts.all, 26);
  await post("admin/statuses", {
    action: "update",
    ...status,
    active: false,
    label: "Hold",
  });
  assert.match((await read()).warning, /Status retired/);
  assert.equal((await read()).counts.all, 0);
  assert.equal(
    (await call("GET", url + "&type=" + type_id, agent)).statusCode,
    400,
  );
  const remove = { action: "delete", id: saved.json().id };
  assert.equal((await post("agent/views", remove, admin)).statusCode, 404);
  assert.equal((await post("agent/views", remove, agent)).statusCode, 200);
  assert.equal((await call("GET", url, agent)).statusCode, 404);
});
