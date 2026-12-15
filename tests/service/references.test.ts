import assert from "node:assert/strict";
import { test } from "node:test";
import { staged } from "./session.ts";
import { publish } from "./articles.ts";
import { staffDesk } from "./internal.ts";

test("review binds a guide to a current publication, ticket, role and destination on every read", async (t) => {
  const s = await staged(t);
  const { toggle, agent, agentId, admin, post, edit, guide, revoke } =
    await staffDesk(s);
  const requester = await s.login();
  await toggle(true);
  const current = await edit({ ...(await edit(guide)), action: "approve" });
  const article = await publish(s, admin, guide.title, "Open Billing.");
  const id = (
    await post("/v1/me/tickets", requester, {
      subject: "Question",
      body: "Invoice",
    })
  ).json().id;
  const lookup = (
    destination: string,
    payload: Record<string, unknown>,
    cookie = agent,
  ) =>
    post(
      "/v1/agent/tickets/" + id + "/guidance",
      cookie,
      { destination, ...payload },
      "lookup",
    );
  const q = { query: "Invoice" };
  assert.equal((await lookup("notes", q, requester)).statusCode, 403);
  assert.equal(
    (await lookup("notes", q, await s.login("admin", "south"))).statusCode,
    404,
  );
  assert.deepEqual((await lookup("replies", { query: "Cobalt" })).json(), []);
  for (const [destination, expected] of [
    ["notes", current.id],
    ["replies", article.id],
  ]) {
    const list = (await lookup(destination, q)).json();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, expected);
    const data = { id: expected, revision: 1, reviewed: true };
    assert.equal(
      (await lookup(destination, { ...data, reviewed: false })).statusCode,
      400,
    );
    assert.equal(
      (await lookup(destination === "notes" ? "replies" : "notes", data))
        .statusCode,
      404,
    );
    const result = await lookup(destination, data);
    assert.equal(
      result.json().excerpt,
      destination === "notes" ? guide.body : "Open Billing.",
    );
    assert.deepEqual((await lookup(destination, data)).json(), result.json());
  }
  const publicCopy = { id: article.id, revision: 1, reviewed: true };
  const staffCopy = { ...publicCopy, id: current.id };
  assert.equal((await revoke()).statusCode, 200);
  assert.equal((await lookup("notes", staffCopy)).statusCode, 404);
  const next = (
    await post("/v1/agent/articles", admin, {
      id: article.id,
      version: article.version,
      title: "Update",
      category: "Test",
      folder: "Guide",
      body: "Different",
    })
  ).json();
  assert.equal(
    (
      await post("/v1/admin/articles", admin, {
        action: "publish",
        id: article.id,
        version: next.version,
      })
    ).statusCode,
    200,
  );
  assert.equal((await lookup("replies", publicCopy)).statusCode, 404);
  assert.equal(
    (await lookup("replies", { ...publicCopy, revision: 2 })).statusCode,
    200,
  );
  assert.equal(
    (
      await post("/v1/admin/staff-access", admin, {
        id: agentId,
        scope: "restricted",
        version: 1,
        unassigned: false,
        outside: false,
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (await lookup("replies", { ...publicCopy, revision: 2 })).statusCode,
    404,
  );
  assert.equal((await lookup("notes", q)).statusCode, 404);
  assert.equal(
    (await s.db.query("SELECT count(*)::int AS n FROM messages")).rows[0].n,
    1,
  );
});
