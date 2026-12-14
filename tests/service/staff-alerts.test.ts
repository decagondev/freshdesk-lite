import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { dispatchNotice } from "../../app/notifications.ts";
const key = () => ({ "idempotency-key": randomUUID() });
const path = "/v1/agent/alerts";
test("Alerts follow the opted-in owner, never include bodies and recheck access before acceptance", async (t) => {
  const { db, login, call } = await staged(t);
  const admin = await login("admin"),
    agent = await login("agent"),
    person = await login(),
    other = await login("agent", "south");
  const who = async (cookie: string) =>
    (await call("GET", "/v1/me", cookie)).json().id;
  const owner = await who(agent),
    backup = await who(admin);
  const set = (
    assignments: boolean,
    replies: boolean,
    session = agent,
    headers = key(),
  ) => call("POST", path, session, { assignments, replies }, headers);
  assert.deepEqual((await call("GET", path, agent)).json(), {
    assignments: false,
    replies: false,
  });
  assert.equal((await set(true, true, person)).statusCode, 403);
  const pref = key();
  assert.equal((await set(true, true, agent, pref)).statusCode, 200);
  assert.equal((await set(true, true, agent, pref)).statusCode, 200);
  assert.equal((await call("GET", path, other)).json().assignments, false);
  const create = async () =>
    (
      await call(
        "POST",
        "/v1/me/tickets",
        person,
        { subject: "Sensitive subject", body: "Private text" },
        key(),
      )
    ).json().id;
  const assign = async (id: string, v = 1, assignee_id = owner) => {
    const header = { ...key(), "if-match": '"' + v + '"' };
    for (let i = 0; i < 2; i++) {
      const result = await call(
        "PATCH",
        "/v1/agent/tickets/" + id,
        admin,
        { assignee_id },
        header,
      );
      assert.equal(result.statusCode, 200, result.body);
    }
  };
  const reply = async (id: string) => {
    const header = key();
    for (let i = 0; i < 2; i++)
      assert.equal(
        (
          await call(
            "POST",
            "/v1/me/tickets/" + id + "/replies",
            person,
            { body: "Hidden body" },
            header,
          )
        ).statusCode,
        201,
      );
  };
  const ticket = await create();
  await assign(ticket);
  assert.equal((await dispatchNotice(db))?.state, "accepted");
  await reply(ticket);
  assert.equal((await dispatchNotice(db))?.state, "accepted");
  assert.equal(await dispatchNotice(db), null);
  await reply(ticket);
  await assign(ticket, 4, backup);
  assert.equal((await dispatchNotice(db))?.state, "suppressed");
  const away = await create();
  await assign(away);
  await assign(away, 2, backup);
  await assign(away, 3);
  assert.equal((await dispatchNotice(db))?.state, "suppressed");
  await set(false, true);
  await set(true, true);
  assert.equal(await dispatchNotice(db), null);
  await reply(away);
  await set(true, false);
  assert.equal(await dispatchNotice(db), null);
  const last = await create();
  await assign(last);
  assert.equal(
    (await call("DELETE", "/v1/admin/members/" + owner, admin)).statusCode,
    204,
  );
  assert.equal((await dispatchNotice(db))?.state, "suppressed");
  const { rows } = await db.query("SELECT payload FROM simulated_deliveries");
  assert.equal(rows.length, 2);
  for (const { payload } of rows) {
    assert.equal(payload.to, "agent@north.example");
    assert.doesNotMatch(
      JSON.stringify(payload),
      /Sensitive|Private|Hidden|requester@/,
    );
    assert.ok(payload.text.endsWith("/?ticket=" + ticket));
  }
  assert.equal(
    (await call("GET", "/v1/agent/tickets/" + ticket, agent)).statusCode,
    401,
  );
  assert.equal(
    (await call("GET", "/v1/agent/tickets/" + ticket, other)).statusCode,
    404,
  );
});
