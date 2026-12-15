import { test } from "node:test";
import { strict as assert } from "node:assert";
import { staged } from "./session.ts";
import { publish } from "./articles.ts";
import { files } from "./documents.ts";
import { emailTicket } from "./email.ts";
test("suggestion ratings support correction without copying content or replaying old events", async (t) => {
  const s = await staged(t),
    { post } = files(s);
  const admin = await s.login("admin"),
    agent = await s.login("agent"),
    south = await s.login("agent", "south");
  const setup = (mode: string, cookie = admin) =>
    post("/v1/admin/ratings", cookie, { mode });
  const id = await emailTicket(s.db);
  await publish(s, admin, "Send a statement", "Show the turquoise document.");
  await s.db.query(
    "UPDATE workspaces SET draft_daily_limit=4 WHERE slug='north'",
  );
  const path = "/v1/agent/tickets/" + id;
  const suggestion = (await s.call("POST", path + "/suggestions", agent)).json()
    .id;
  assert.ok(suggestion);
  const data = {
    suggestion,
    rating: "helpful",
    reason: "accurate",
    version: 0,
  };
  const rate = (body: Record<string, unknown>, cookie = agent, key?: string) =>
    post(path + "/ratings", cookie, body, key);
  const events = async () =>
    (
      await s.db.query(
        "SELECT payload FROM simulated_rating_events ORDER BY payload->>'version'",
      )
    ).rows.map((r) => r.payload);
  assert.equal((await rate(data)).statusCode, 409);
  assert.equal((await setup("simulated", agent)).statusCode, 403);
  assert.equal((await setup("simulated")).statusCode, 200);
  assert.equal((await rate(data, south)).statusCode, 404);
  assert.equal((await rate(data, admin)).statusCode, 404);
  assert.equal((await rate({ ...data, reason: "Free text" })).statusCode, 400);
  assert.equal((await rate({ ...data, text: "Free text" })).statusCode, 400);
  const first = () => rate(data, agent, "one");
  for (const r of await Promise.all([first(), first()]))
    assert.deepEqual(r.json(), { version: 1 });
  assert.deepEqual(await events(), [{ ...data, version: 1 }]);
  const change = { ...data, rating: "unhelpful", reason: "tone", version: 1 };
  const edits = await Promise.all([rate(change), rate(change)]);
  assert.deepEqual(edits.map((r) => r.statusCode).sort(), [200, 409]);
  assert.deepEqual(await events(), [
    { ...data, version: 1 },
    { ...change, version: 2 },
  ]);
  assert.equal((await first()).json().version, 1);
  assert.equal(
    (await s.call("GET", path + "/ratings", agent)).json()[0].version,
    2,
  );
  await setup("local");
  assert.equal((await rate({ ...data, version: 2 })).json().version, 3);
  await setup("off");
  assert.equal((await first()).statusCode, 409);
  assert.deepEqual((await s.call("GET", path + "/ratings", agent)).json(), []);
  await setup("simulated");
  assert.equal(
    (await s.call("GET", path + "/ratings", agent)).json()[0].version,
    3,
  );
  assert.equal((await events()).length, 2);
  const staff = (await s.call("GET", "/v1/me", agent)).json().id;
  assert.equal(
    (
      await post("/v1/admin/staff-access", admin, {
        id: staff,
        scope: "restricted",
        version: 1,
        unassigned: false,
        outside: false,
      })
    ).statusCode,
    200,
  );
  assert.equal((await first()).statusCode, 404);
  assert.equal((await s.db.query("SELECT * FROM mail_outbox")).rowCount, 0);
  assert.equal(
    (await s.db.query("SELECT * FROM suggestion_reviews WHERE state='preview'"))
      .rowCount,
    1,
  );
});
