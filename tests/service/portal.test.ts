import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";

test("personal history uses an exclusive cursor independent of new tickets", async (t) => {
  const { call, login, db } = await staged(t);
  const person = await login();
  const url = "/v1/me/tickets";
  const create = async (n: number) => {
    const res = await call(
      "POST",
      url,
      person,
      { subject: "Question " + n, body: "Hello" },
      { "idempotency-key": "entry" + n },
    );
    assert.deepEqual(Object.keys(res.json()).sort(), [
      "id",
      "number",
      "status",
    ]);
  };
  for (let i = 1; i <= 26; i++) await create(i);
  await db.query("UPDATE tickets SET created_at=now()");
  const first = (await call("GET", url, person)).json();
  assert.equal(first.next, 2);
  assert.equal(first.tickets.length, 25);
  await create(27);
  const last = (
    await call("GET", url + "?before=" + first.next, person)
  ).json();
  assert.equal(last.next, null);
  assert.deepEqual(
    last.tickets.map((t: { number: number }) => t.number),
    [1],
  );
  assert.deepEqual(
    (await call("GET", url, await login("requester", "south"))).json().tickets,
    [],
  );
  assert.equal((await call("GET", url, await login("agent"))).statusCode, 403);
});
