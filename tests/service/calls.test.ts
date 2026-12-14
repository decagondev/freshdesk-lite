import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
const path = "/v1/agent/calls";
const key = () => ({ "idempotency-key": randomUUID() });
const input = {
  outcome: "missed",
  phone: "+1 202 555 0102",
  reference: null,
  confirmed: false,
  summary: "Private callback",
  callback: "2030-11-12T14:00:00.000Z",
};
test("shared number never merges callers and a retry creates only one private summary and callback", async (t) => {
  const { db, call, login } = await staged(t);
  const agent = await login("agent"),
    requester = await login(),
    south = await login("agent", "south");
  const create = (headers = key()) => call("POST", path, agent, input, headers);
  const retry = key();
  const [a, b] = await Promise.all([create(retry), create(retry)]);
  assert.equal(a.statusCode, 200);
  assert.deepEqual(a.json(), b.json());
  const c = await create();
  assert.notEqual(a.json().ticket, c.json().ticket);
  assert.equal(
    (await db.query("SELECT DISTINCT requester_id FROM tickets")).rowCount,
    2,
  );
  assert.equal(
    (await db.query("SELECT * FROM messages WHERE visibility='private'"))
      .rowCount,
    2,
  );
  assert.equal((await call("GET", path, agent)).json().length, 2);
  assert.deepEqual((await call("GET", path, south)).json(), []);
  assert.equal((await call("GET", path, requester)).statusCode, 403);
  assert.equal(
    (await call("POST", path, requester, input, key())).statusCode,
    403,
  );
  const url = "/v1/agent/tickets/" + a.json().ticket;
  assert.equal(
    (
      await call(
        "POST",
        url + "/replies",
        agent,
        { body: "No" },
        { ...key(), "if-match": '"2"' },
      )
    ).statusCode,
    409,
  );
  assert.equal(
    (await call("POST", path + "/complete", south, { id: a.json().id }, key()))
      .statusCode,
    409,
  );
  const complete = key();
  for (let n = 0; n < 2; n++)
    assert.equal(
      (
        await call(
          "POST",
          path + "/complete",
          agent,
          { id: a.json().id },
          complete,
        )
      ).statusCode,
      200,
    );
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE event='call.completed'"))
      .rowCount,
    1,
  );
});
test("confirmed reference is mandatory to link a call and customer-visible history is identical", async (t) => {
  const { call, login } = await staged(t);
  const customer = await login(),
    agent = await login("agent");
  const ticket = (
    await call(
      "POST",
      "/v1/me/tickets",
      customer,
      { subject: "Subject", body: "Question" },
      key(),
    )
  ).json();
  const read = async () =>
    (await call("GET", "/v1/me/tickets/" + ticket.id, customer)).json();
  const before = await read();
  const linked = { ...input, reference: ticket.number, confirmed: true };
  for (const bad of [
    { confirmed: false },
    { recording: "audio" },
    { transcript: "Text" },
    { outcome: "none" },
  ])
    assert.equal(
      (await call("POST", path, agent, { ...linked, ...bad }, key()))
        .statusCode,
      400,
    );
  assert.equal(
    (await call("POST", path, agent, { ...linked, reference: 99 }, key()))
      .statusCode,
    404,
  );
  const logged = await call("POST", path, agent, linked, key());
  assert.equal(logged.json().ticket, ticket.id);
  assert.deepEqual(await read(), before);
  const internal = (
    await call("GET", "/v1/agent/tickets/" + ticket.id, agent)
  ).json();
  assert.equal(internal.messages.at(-1).call.confirmed, true);
  assert.equal(internal.messages.at(-1).visibility, "private");
});
