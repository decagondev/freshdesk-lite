import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { configure } from "./form-fixture.ts";

test("Creation and staff edits share validation and preserve unrelated values after a conflict", async (t) => {
  const s = await staged(t);
  const { login, call, db } = s;
  const requester = await login(),
    agent = await login("agent");
  const { config, amount, checked, hidden, admin, publish, type_id } =
    await configure(s);
  const foreign = await configure(s, "south");
  const key = (v: string = randomUUID()) => ({ "idempotency-key": v });
  const create = (answers: Record<string, unknown>, token?: string) =>
    call(
      "POST",
      "/v1/me/tickets",
      requester,
      {
        subject: "Question",
        body: "How?",
        form_version: config.version,
        answers,
      },
      key(token),
    );
  for (const answers of [
    { [amount.id]: 11 },
    { [checked.id]: false },
    { [hidden.id]: "x" },
    { [foreign.amount.id]: 0 },
  ])
    assert.equal((await create(answers)).statusCode, 422);
  const initial = { [amount.id]: 0 };
  const created = await create(initial, "one");
  assert.equal(created.statusCode, 201, created.body);
  assert.deepEqual((await create(initial, "one")).json(), created.json());
  assert.equal(created.json().number, 1);
  const path = "/v1/agent/tickets/" + created.json().id;
  const read = async () => (await call("GET", path, agent)).json();
  const patch = (
    version: number,
    answers: Record<string, unknown>,
    token?: string,
    user = agent,
    form_version = config.version,
  ) =>
    call(
      "PATCH",
      path,
      user,
      { answers, form_version },
      { ...key(token), "if-match": '"' + version + '"' },
    );
  for (const invalid of [
    { [amount.id]: 11 },
    { [checked.id]: "false" },
    { [hidden.id]: "x" },
    { [foreign.checked.id]: true },
    { [randomUUID()]: 0 },
  ])
    assert.equal((await patch(1, invalid)).statusCode, 422);
  assert.equal(
    (await patch(1, initial, undefined, foreign.admin)).statusCode,
    404,
  );
  const jobs = [{ [amount.id]: 3 }, { [checked.id]: false }];
  const raced = await Promise.all(
    jobs.map((data, i) => patch(1, data, "edit" + i, i ? admin : agent)),
  );
  assert.deepEqual(raced.map((r) => r.statusCode).sort(), [200, 412]);
  const loser = raced.findIndex((r) => r.statusCode === 412);
  const retry = await patch(2, jobs[loser], "again");
  assert.equal(retry.statusCode, 200, retry.body);
  assert.deepEqual((await patch(2, jobs[loser], "again")).json(), retry.json());
  const ticket = await read();
  assert.deepEqual(
    ticket.fields.map((f: { value: unknown }) => f.value),
    [3, false],
  );
  assert.equal(ticket.answer_history.length, 3);
  assert.equal(ticket.answer_history.at(-1).after, 0);
  const { id, type_id: _, ...definition } = amount;
  const changed = await publish("fields", {
    id,
    type_id,
    version: config.version,
    field: { ...definition, label: "Units" },
  });
  assert.equal((await patch(3, initial)).statusCode, 409);
  assert.equal(
    (await patch(3, { [amount.id]: null }, undefined, agent, changed.version))
      .statusCode,
    200,
  );
  const updated = await read();
  assert.equal(updated.answer_history[0].label, "Units");
  assert.equal(updated.answer_history.at(-1).label, "Quantity");
  assert.equal(updated.fields[1].value, false);
  assert.equal((await db.query("SELECT * FROM answer_changes")).rowCount, 4);
});
