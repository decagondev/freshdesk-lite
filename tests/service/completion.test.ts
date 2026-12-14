import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { configure } from "./form-fixture.ts";

test("Requirements apply to the mapped destination and failed completion leaves no events", async (t) => {
  const s = await staged(t);
  const { login, call, db } = s;
  const { config, amount, checked, admin, publish, type_id } =
    await configure(s);
  const { id, type_id: _, ...field } = checked;
  const rule = { ...field, requiredFor: ["resolved", "closed"] };
  const current = await publish("fields", {
    type_id,
    id,
    version: config.version,
    field: rule,
  });
  const key = (k: string = randomUUID()) => ({ "idempotency-key": k });
  const resolved = (
    await call(
      "POST",
      "/v1/admin/statuses",
      admin,
      { action: "create", state: "resolved", label: "Fixed" },
      key(),
    )
  ).json().id;
  const agent = await login("agent"),
    customer = await login();
  const create = async (cookie = customer) =>
    (
      await call(
        "POST",
        "/v1/me/tickets",
        cookie,
        { subject: "Delivery", body: "Help" },
        key(),
      )
    ).json().id;
  const first = await create();
  const patch = (
    ticket: string,
    v: number,
    body: Record<string, unknown>,
    token?: string,
    cookie = agent,
  ) =>
    call("PATCH", "/v1/agent/tickets/" + ticket, cookie, body, {
      ...key(token),
      "if-match": '"' + v + '"',
    });
  const partial = {
    status: resolved,
    priority: "urgent",
    answers: { [amount.id]: 0 },
    form_version: current.version,
  };
  const result = await patch(first, 1, partial, "finish");
  assert.equal(result.statusCode, 422, result.body);
  assert.deepEqual(result.json().fieldErrors, {
    [id]: "Required for resolved.",
  });
  assert.equal((await patch(first, 1, { status: "resolved" })).statusCode, 422);
  for (const table of ["ticket_answers", "answer_changes", "ticket_changes"])
    assert.equal((await db.query("SELECT * FROM " + table)).rowCount, 0);
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE event='ticket.updated'"))
      .rowCount,
    0,
  );
  assert.deepEqual(
    (await db.query("SELECT status,priority,version FROM tickets")).rows,
    [{ status: "open", priority: "normal", version: 1 }],
  );
  const complete = { ...partial, answers: { [id]: false, [amount.id]: 0 } };
  const done = await patch(first, 1, complete, "finish");
  assert.equal(done.statusCode, 200, done.body);
  assert.deepEqual(
    (await patch(first, 1, complete, "finish")).json(),
    done.json(),
  );
  assert.equal((await db.query("SELECT * FROM ticket_changes")).rowCount, 1);
  assert.equal((await db.query("SELECT * FROM answer_changes")).rowCount, 2);
  assert.equal(
    (
      await patch(first, 2, {
        answers: { [id]: null },
        form_version: current.version,
      })
    ).statusCode,
    422,
  );
  assert.equal((await patch(first, 2, { status: "closed" })).statusCode, 200);
  const second = await create();
  assert.equal((await patch(second, 1, { status: "pending" })).statusCode, 200);
  const reopened = await call(
    "POST",
    "/v1/me/tickets/" + second + "/replies",
    customer,
    { body: "New detail" },
    key(),
  );
  assert.equal(reopened.json().status, "open");
  const foreign = await configure(s, "south");
  const third = await create(await login("requester", "south"));
  assert.equal(
    (await patch(third, 1, { status: "resolved" }, undefined, foreign.admin))
      .statusCode,
    200,
  );
  await publish("fields", {
    type_id,
    id,
    version: current.version,
    field: { ...rule, active: false },
  });
  assert.equal(
    (await patch(second, 3, { status: "resolved" })).statusCode,
    200,
  );
});
