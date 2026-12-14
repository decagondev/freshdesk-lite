import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";

test("Workspace spelling survives equivalent tags, races and replay", async (t) => {
  const { db, call, login } = await staged(t);
  const north = await login(),
    south = await login("requester", "south"),
    agent = await login("agent"),
    other = await login("agent", "south");
  const create = async (session: string) =>
    (
      await call(
        "POST",
        "/v1/me/tickets",
        session,
        { subject: "Help", body: "Test" },
        { "idempotency-key": randomUUID() },
      )
    ).json().id;
  const id = await create(north),
    second = await create(north),
    third = await create(south);
  const patch = (
    id: string,
    version: number,
    tags: Record<string, unknown>,
    cookie = agent,
    key: string = randomUUID(),
  ) =>
    call(
      "PATCH",
      "/v1/agent/tickets/" + id,
      cookie,
      { tags },
      { "idempotency-key": key, "if-match": '"' + version + '"' },
    );
  const load = async (id: string, session = agent) =>
    (await call("GET", "/v1/agent/tickets/" + id, session)).json();
  const input = {
    add: ["  Front   Desk ", "front desk", "Ｆront Desk", "Cafe\u0301", "CAFÉ"],
  };
  assert.equal((await patch(id, 1, input, other)).statusCode, 404);
  assert.equal((await patch(id, 1, input, north)).statusCode, 403);
  const applied = await patch(id, 1, input, agent, "add");
  assert.equal(applied.statusCode, 200, applied.body);
  assert.deepEqual(
    (await patch(id, 1, input, agent, "add")).json(),
    applied.json(),
  );
  assert.deepEqual((await load(id)).tags, ["Café", "Front Desk"]);
  assert.equal((await patch(id, 2, input)).json().version, 2);
  assert.equal(
    (await patch(second, 1, { add: ["FRONT DESK"] })).statusCode,
    200,
  );
  assert.deepEqual((await load(second)).tags, ["Front Desk"]);
  assert.equal(
    (await patch(third, 1, { add: ["FRONT DESK"] }, other)).statusCode,
    200,
  );
  assert.deepEqual((await load(third, other)).tags, ["FRONT DESK"]);
  assert.equal((await db.query("SELECT * FROM workspace_tags")).rowCount, 3);
  const race = await Promise.all(
    ["front desk", "Front Desk"].map((tag) => patch(id, 2, { remove: [tag] })),
  );
  assert.deepEqual(race.map((r) => r.statusCode).sort(), [200, 412]);
  const result = await load(id);
  assert.deepEqual(result.tags, ["Café"]);
  assert.deepEqual(
    result.changes.map((c: { values: { tags: unknown } }) => c.values.tags),
    [
      { added: ["Front Desk", "Café"], removed: [] },
      { added: [], removed: ["Front Desk"] },
    ],
  );
  assert.doesNotMatch(
    (await call("GET", "/v1/me/tickets/" + id, north)).body,
    /Café|Front Desk|tags/,
  );
  assert.equal((await patch(id, 3, { add: ["x".repeat(41)] })).statusCode, 400);
  assert.equal((await patch(id, 3, { add: [" ", ","] })).statusCode, 400);
  assert.equal(
    (await patch(id, 3, { add: ["a"], remove: ["A"] })).statusCode,
    422,
  );
  assert.equal(
    (
      await patch(id, 3, {
        add: Array.from({ length: 12 }, (_, i) => "tag" + i),
      })
    ).statusCode,
    422,
  );
  await db.query(
    `INSERT INTO workspace_tags(workspace_id,normalized,label) SELECT workspace_id,'extra'||n,'extra'||n FROM tickets CROSS JOIN generate_series(1,498)n WHERE id=$1`,
    [id],
  );
  assert.equal(
    (await patch(id, 3, { add: ["new"], remove: ["Café"] })).statusCode,
    422,
  );
  assert.deepEqual((await load(id)).tags, ["Café"]);
  assert.equal((await patch(id, 3, { add: ["Front Desk"] })).statusCode, 200);
});
