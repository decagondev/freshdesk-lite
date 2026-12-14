import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { emailTicket } from "./email.ts";
import { staged } from "./session.ts";
const key = () => ({ "idempotency-key": randomUUID() });
async function setup(t: TestContext) {
  const s = await staged(t);
  const { db, login, call } = s;
  const admin = await login("admin");
  const email = "requester@north.example";
  const ticket = await emailTicket(db, email);
  const id = (await call("GET", "/v1/agent/tickets/" + ticket, admin)).json()
    .contact.id;
  const url = "/v1/admin/contacts/" + id + "/link";
  const review = async () => (await call("GET", url, admin)).json();
  const save = (change: object, headers = key()) =>
    call("POST", url, admin, { ...change }, headers);
  return { ...s, admin, id, email, ticket, url, review, save };
}
test("admin reviews shared evidence, reverses mistaken association without changing original authors or ticket access", async (t) => {
  const { db, call, admin, email, ticket, login, url, review, save } =
    await setup(t);
  assert.equal((await review()).action, null);
  const requester = await login(),
    agent = await login("agent");
  const member = (await call("GET", "/v1/me", requester)).json().id;
  const before = async () =>
    (
      await db.query(
        "SELECT requester_id,author_id FROM tickets t JOIN messages m ON (t.workspace_id,t.id)=(m.workspace_id,m.ticket_id) WHERE t.id=$1",
        [ticket],
      )
    ).rows;
  const original = await before();
  for (const who of [requester, agent])
    assert.equal((await call("GET", url, who)).statusCode, 403);
  assert.equal(
    (await call("GET", url, await login("admin", "south"))).statusCode,
    404,
  );
  const plan = await review();
  const link = {
    action: "link",
    confirmed: true,
    member,
    snapshot: plan.snapshot,
  };
  assert.equal((await save({ ...link, confirmed: false })).statusCode, 400);
  assert.equal((await call("POST", url, agent, link, key())).statusCode, 403);
  await call(
    "POST",
    "/v1/agent/contacts",
    admin,
    { action: "create", name: "Shared inbox", email },
    key(),
  );
  assert.equal((await save(link)).statusCode, 409);
  const shared = await review();
  assert.equal(shared.shared, true);
  assert.equal(shared.matches.length, 2);
  link.snapshot = shared.snapshot;
  assert.equal((await save({ ...link, member: randomUUID() })).statusCode, 409);
  const retry = key();
  for (const result of await Promise.all([
    save(link, retry),
    save(link, retry),
  ]))
    assert.equal(result.statusCode, 200);
  const linked = await review();
  assert.equal(linked.member, member);
  assert.equal(linked.history.length, 1);
  assert.equal(
    (await call("GET", "/v1/me/tickets/" + ticket, requester)).statusCode,
    404,
  );
  const undo = { ...link, action: "unlink", snapshot: linked.snapshot };
  assert.equal((await save(undo)).statusCode, 200);
  const reversed = await review();
  assert.equal(reversed.member, null);
  assert.deepEqual(
    reversed.history.map((x: { action: string }) => x.action),
    ["unlinked", "linked"],
  );
  assert.equal(reversed.history[0].administrator, "Robin");
  assert.equal((await save(link)).statusCode, 409);
  assert.deepEqual(await before(), original);
});
test("revocation invalidates a match and reactivation requires new verification", async (t) => {
  const { call, login, admin, email, review, save } = await setup(t);
  const member = (await call("GET", "/v1/me", await login())).json().id;
  const link = {
    action: "link",
    confirmed: true,
    member,
    snapshot: (await review()).snapshot,
  };
  assert.equal((await save(link)).statusCode, 200);
  assert.equal(
    (await call("DELETE", "/v1/admin/members/" + member, admin)).statusCode,
    204,
  );
  const revoked = await review();
  assert.equal(revoked.action, null);
  assert.equal(revoked.member, null);
  assert.equal(revoked.history[0].action, "revoked");
  assert.equal((await save(link)).statusCode, 409);
  await call("POST", "/v1/admin/members", admin, {
    name: "Reinvited",
    role: "requester",
    email,
  });
  assert.equal((await review()).action, null);
  await login();
  assert.equal((await review()).action, "link");
});
