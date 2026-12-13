import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import type { TestContext } from "node:test";

async function scenario(t: TestContext) {
  const stage = await staged(t);
  const { login, call } = stage;
  const [requester, a, b] = await Promise.all([
    login(),
    login("agent"),
    login("admin"),
  ]);
  const who = async (session: string) =>
    (await call("GET", "/v1/me", session)).json().id;
  const create = async () =>
    (
      await call(
        "POST",
        "/v1/me/tickets",
        requester,
        { subject: "Help", body: "Details" },
        { "idempotency-key": randomUUID() },
      )
    ).json().id;
  const patch = (
    ticket: string,
    session: string,
    v: number,
    body: Record<string, unknown>,
    key = randomUUID(),
  ) =>
    call("PATCH", "/v1/agent/tickets/" + ticket, session, body, {
      "idempotency-key": key,
      "if-match": '"' + v + '"',
    });
  return { ...stage, who, create, patch, a, b, requester };
}
test("two concurrent claims leave one winner, then a versioned handoff", async (t) => {
  const { db, a, b, create, patch, who } = await scenario(t);
  const ticket = await create();
  const ids = await Promise.all([who(a), who(b)]);
  const claims = await Promise.all(
    [a, b].map((session, i) =>
      patch(ticket, session, 1, { assignee_id: ids[i] }),
    ),
  );
  assert.deepEqual(claims.map((r) => r.statusCode).sort(), [200, 412]);
  const winner = claims.findIndex((r) => r.statusCode === 200);
  assert.equal(claims[1 - winner].json().version, 2);
  assert.equal(
    (await db.query("SELECT assignee_id FROM tickets")).rows[0].assignee_id,
    ids[winner],
  );
  const body = { priority: "urgent", assignee_id: ids[1 - winner] };
  const key = randomUUID();
  const transfer = await patch(ticket, b, 2, body, key);
  assert.equal(transfer.json().priority, "urgent");
  assert.deepEqual(
    (await patch(ticket, b, 2, body, key)).json(),
    transfer.json(),
  );
  const events = (
    await db.query("SELECT * FROM ticket_changes ORDER BY version")
  ).rows;
  assert.equal(events.length, 2);
  assert.equal(events[1].before_values.assignee_id, ids[winner]);
  assert.equal(events[1].after_values.assignee_id, ids[1 - winner]);
});
test("only permitted transitions succeed, closed history stays immutable", async (t) => {
  const { a, create, patch, db } = await scenario(t);
  const states = ["open", "pending", "resolved", "closed"];
  const legal = [
    "open:pending",
    "open:resolved",
    "pending:open",
    "pending:resolved",
    "resolved:open",
    "resolved:closed",
  ];
  for (const from of states)
    for (const to of states) {
      const id = await create();
      await db.query("UPDATE tickets SET status=$2 WHERE id=$1", [id, from]);
      const res = await patch(id, a, 1, { status: to });
      assert.equal(
        res.statusCode,
        legal.includes(from + ":" + to) ? 200 : 409,
        from + ":" + to,
      );
    }
  const id = await create();
  await db.query("UPDATE tickets SET status='closed' WHERE id=$1", [id]);
  assert.equal((await patch(id, a, 1, { priority: "low" })).statusCode, 409);
});
test("inactive, foreign and requester assignments never succeed", async (t) => {
  const { call, a, b, requester, login, create, who, patch } =
    await scenario(t);
  const id = await create();
  const other = await login("agent", "south");
  const former = await who(a);
  assert.equal(
    (await call("DELETE", "/v1/admin/members/" + former, b)).statusCode,
    204,
  );
  for (const value of [former, await who(other), await who(requester)])
    assert.equal(
      (await patch(id, b, 1, { assignee_id: value })).statusCode,
      422,
    );
  assert.equal(
    (await patch(id, other, 1, { priority: "high" })).statusCode,
    404,
  );
  assert.equal(
    (await patch(id, requester, 1, { priority: "high" })).statusCode,
    403,
  );
  assert.equal(
    (await call("PATCH", "/v1/agent/tickets/" + id, b, { priority: "high" }))
      .statusCode,
    428,
  );
});
