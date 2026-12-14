import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
const key = () => ({ "idempotency-key": randomUUID() });
async function setup(t: import("node:test").TestContext) {
  const s = await staged(t);
  const { login, call, mailbox } = s;
  const agent = await login("agent");
  const target = { workspace: "north", email: "requester@north.example" };
  await call("POST", "/v1/widget/code", "", target);
  const session = randomUUID();
  const body = {
    ...mailbox.at(-1)!,
    chat: session,
    request: { subject: "Help please", body: "First" },
  };
  const start = () => call("POST", "/v1/widget/request", "", body);
  const post = (input: object) =>
    call("POST", "/v1/widget/chat", "", { session, ...input });
  const presence = (available: boolean) =>
    call("POST", "/v1/agent/chat", agent, { available }, key());
  return { ...s, agent, start, post, presence };
}
test("lost acknowledgement, two resume cursors and private activity share one ordered public stream", async (t) => {
  const { call, agent, db, start, post, presence, login } = await setup(t);
  await presence(true);
  for (const res of await Promise.all([start(), start()]))
    assert.deepEqual(res.json(), { number: 1, chat: true });
  const send = { action: "send", client: randomUUID(), body: "Second" };
  const ack = (await post(send)).json();
  assert.ok(ack.ack);
  for (const r of await Promise.all([post(send), post(send)]))
    assert.deepEqual(r.json(), ack);
  assert.equal((await post({ ...send, body: "Changed" })).statusCode, 409);
  const { active } = (await call("GET", "/v1/agent/chat", agent)).json();
  assert.equal(active.length, 1);
  const path = "/v1/agent/tickets/" + active[0].id;
  for (const [kind, body, version] of [
    ["notes", "Staff only", 2],
    ["replies", "Third", 3],
  ]) {
    assert.equal(
      (
        await call(
          "POST",
          path + "/" + kind,
          agent,
          { body },
          { ...key(), "if-match": '"' + version + '"' },
        )
      ).statusCode,
      201,
    );
  }
  const read = (after: number) => post({ action: "read", after });
  const [first, second] = (await Promise.all([read(0), read(1)])).map((r) =>
    r.json(),
  );
  assert.deepEqual(
    first.messages.map((m: { body: string }) => m.body),
    ["First", "Second", "Third"],
  );
  assert.equal(first.cursor, 3);
  assert.equal(second.cursor, 3);
  assert.equal(second.messages[0].id, ack.ack);
  assert.deepEqual(first.messages.slice(1), second.messages);
  assert.deepEqual((await read(3)).json().messages, []);
  assert.equal(
    (await post({ action: "read", session: randomUUID(), after: 0 }))
      .statusCode,
    410,
  );
  assert.equal(
    (await call("GET", "/v1/agent/chat", await login("agent", "south"))).json()
      .active,
    null,
  );
  await presence(false);
  assert.equal((await read(3)).json().staffed, false);
  assert.ok(
    (await post({ ...send, client: randomUUID(), body: "Follow up" })).json()
      .ack,
  );
  await post({ action: "end" });
  assert.equal((await post({ ...send, client: randomUUID() })).statusCode, 410);
  assert.equal((await read(0)).statusCode, 410);
  assert.equal((await db.query("SELECT * FROM messages")).rowCount, 5);
  assert.equal((await db.query("SELECT * FROM tickets")).rowCount, 1);
});
test("unstaffed sessions fall back to one request, even after staffing changes", async (t) => {
  const { start, db, presence, post } = await setup(t);
  assert.deepEqual((await start()).json(), { number: 1, chat: false });
  await presence(true);
  assert.deepEqual((await start()).json(), { number: 1, chat: false });
  assert.equal((await post({ action: "read", after: 0 })).statusCode, 410);
  assert.equal((await db.query("SELECT * FROM chat_sessions")).rowCount, 0);
});
test("expired session cannot write or resume", async (t) => {
  const { start, db, presence, post } = await setup(t);
  await presence(true);
  await start();
  await db.query("UPDATE chat_sessions SET expires_at=now()");
  assert.equal((await post({ action: "read", after: 0 })).statusCode, 410);
  assert.equal(
    (await post({ action: "send", client: randomUUID(), body: "Late" }))
      .statusCode,
    410,
  );
});
