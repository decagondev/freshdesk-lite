import { test } from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { configure } from "./form-fixture.ts";
import { product } from "./tree-fixture.ts";

test("10,000-ticket reference set for approved fields, current type, membership, retirement and replay", async (t) => {
  const s = await staged(t);
  const { call, login, db } = s;
  const { admin, type_id, amount, add, publish } = await configure(
    s,
    "north",
    "Devices",
    { ...product, filterable: true },
  );
  const common = {
    active: true,
    visibility: "staff" as const,
    filterable: true,
    position: 4,
  };
  const number = await add({
    ...common,
    label: "Total",
    kind: "number",
    min: 0,
    max: 10,
  });
  const bool = await add({ ...common, label: "Paid", kind: "checkbox" });
  const date = await add({ ...common, label: "Due", kind: "date" });
  const hidden = await add({
    ...common,
    label: "Hidden data",
    visibility: "hidden",
    kind: "date",
  });
  const version = (await call("GET", "/v1/admin/forms", admin)).json().version;
  const agent = await login("agent"),
    south = await login("agent", "south");
  const { id: who, workspace_id: w } = (
    await call("GET", "/v1/me", agent)
  ).json();
  await db.query(
    `INSERT INTO tickets(workspace_id,requester_id,number,subject,type_id,assignee_id)
 SELECT workspace_id,id,n,'Part '||n,CASE WHEN n%7<>0 THEN $2::uuid END,CASE WHEN n%2=0 THEN $3::uuid END FROM members CROSS JOIN generate_series(1,10000)n WHERE workspace_id=$1 AND role='requester'`,
    [w, type_id, who],
  );
  await db.query(
    `INSERT INTO ticket_answers(workspace_id,ticket_id,field_id,value,form_version)
 SELECT workspace_id,id,$2,CASE WHEN number%101=0 THEN '"desk"'::jsonb ELSE '"mobile"'::jsonb END,$3 FROM tickets WHERE workspace_id=$1`,
    [w, amount.id, version],
  );
  for (const [id, value] of [
    [number.id, 0],
    [bool.id, false],
    [date.id, "2026-12-14"],
  ]) {
    await db.query(
      "INSERT INTO ticket_answers(workspace_id,ticket_id,field_id,value,form_version) SELECT workspace_id,id,$2,$3,$4 FROM tickets WHERE workspace_id=$1 AND number<=2",
      [w, id, JSON.stringify(value), version],
    );
  }
  await db.query("ANALYZE ticket_answers");
  const plan = await db.query(
    "EXPLAIN SELECT ticket_id FROM ticket_answers WHERE workspace_id=$1 AND field_id=$2 AND jsonb_hash(value)=jsonb_hash($3::jsonb) AND value=$3::jsonb",
    [w, amount.id, '"desk"'],
  );
  assert.match(JSON.stringify(plan.rows), /answer_lookup/);
  const get = async (query: string, cookie = agent) => {
    const r = await call("GET", "/v1/agent/tickets?" + query, cookie);
    assert.equal(r.statusCode, 200, r.body);
    return r.json();
  };
  for (const [id, value] of [
    [number.id, "0"],
    [bool.id, "false"],
    [date.id, "2026-12-14"],
  ]) {
    const r = await get("field=" + id + "&answer=" + value);
    assert.equal(r.counts.all, 2);
    assert.equal((await get("field=" + id + "&answer=bad")).counts.all, 0);
  }
  const field = amount.id,
    query = "field=" + field + "&answer=desk";
  assert.equal((await get(query, south)).counts.all, 0);
  assert.ok(
    !JSON.stringify(
      await get("field=" + hidden.id + "&answer=2026-12-14"),
    ).includes("Hidden data"),
  );
  const save = () =>
    call(
      "POST",
      "/v1/agent/views",
      agent,
      { action: "save", name: "Check", filters: { field, answer: "desk" } },
      { "idempotency-key": "filter" },
    );
  const id = (await save()).json().id;
  assert.ok(id);
  assert.equal((await save()).json().id, id);
  const view = "view=" + id;
  const reference = Array.from({ length: 10000 }, (_, i) => i + 1).filter(
    (n) => n % 101 === 0 && n % 7 !== 0,
  );
  const verify = async (expected: number[]) => {
    const all: number[] = [];
    let cursor = "";
    do {
      const r = await get(view + cursor);
      assert.equal(r.counts.all, expected.length);
      all.push(...r.tickets.map((x: { number: number }) => x.number));
      cursor = r.next ? "&before=" + r.next : "";
    } while (cursor);
    assert.deepEqual(
      all.sort((a, b) => a - b),
      expected,
    );
  };
  await verify(reference);
  await db.query(
    "UPDATE members SET staff_scope='restricted',allow_outside=true WHERE id=$1",
    [who],
  );
  await verify(reference.filter((n) => n % 2 === 0));
  const change = {
    type_id,
    id: field,
    version,
    field: { ...product, filterable: true, active: false },
  };
  await publish("fields", change);
  for (const arg of [query, view]) {
    const r = await get(arg);
    assert.match(r.warning, /unavailable/);
    assert.equal(r.counts.all, 0);
    assert.ok(!JSON.stringify(r).includes("Desktop"));
    assert.deepEqual(
      (await call("GET", "/v1/agent/export?" + arg, agent)).json(),
      [],
    );
  }
  await publish("fields", {
    ...change,
    version: version + 1,
    field: { ...product, filterable: true, visibility: "hidden" },
  });
  await verify([]);
  assert.ok(!JSON.stringify(await get(view)).includes(field));
});
