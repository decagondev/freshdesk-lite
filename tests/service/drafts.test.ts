import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { publish } from "./articles.ts";
import { candidate, generate, simulated } from "../../app/drafts.ts";

test("candidate is bounded by time, evidence, exact text and a single citation", async () => {
  const source = {
    id: randomUUID(),
    revision: 1,
    title: "Invoice",
    body: "Open Billing.",
  };
  const payload = { question: "Invoice", sources: [source] };
  const valid = { text: source.body, sources: [source.id] };
  for (const bad of [
    null,
    {},
    [],
    { text: source.body },
    { ...valid, sources: [randomUUID()] },
    { ...valid, text: "I promise a refund." },
    { ...valid, text: "Another article." },
    { ...valid, send: true },
  ]) {
    assert.equal((await candidate(payload, async () => bad)).action, "abstain");
  }
  assert.deepEqual(
    await candidate(payload, async () => {
      throw Error();
    }),
    { action: "abstain", reason: "unavailable" },
  );
  let aborted = false;
  assert.deepEqual(
    await candidate(
      payload,
      async (_, signal) =>
        new Promise((resolve) =>
          signal.addEventListener("abort", () => {
            aborted = true;
            resolve(valid);
          }),
        ),
      5,
    ),
    { action: "abstain", reason: "timeout" },
  );
  assert.ok(aborted);
  assert.equal(
    (
      await candidate(payload, async (input) => {
        input.sources[0].body = "A commitment";
        return { ...valid, text: "A commitment" };
      })
    ).action,
    "abstain",
  );
  assert.equal((await candidate(payload, simulated)).action, "draft");
});

test("per-workspace quota, no calls on abstention and withdrawal while generating", async (t) => {
  const s = await staged(t);
  const user = await s.login(),
    agent = await s.login("agent"),
    admin = await s.login("admin");
  const header = () => ({ "idempotency-key": randomUUID() });
  const create = async (body: string) =>
    (
      await s.call(
        "POST",
        "/v1/me/tickets",
        user,
        { subject: "Question", body },
        header(),
      )
    ).json().id;
  const ticket = await create("Invoice");
  const staff = (await s.call("GET", "/v1/me", agent)).json().id;
  const w = (await s.db.query("SELECT id FROM workspaces WHERE slug='north'"))
    .rows[0].id;
  const path = "/v1/agent/tickets/" + ticket + "/suggestions";
  const run = async () => (await s.call("POST", path, agent)).json();
  assert.equal((await s.call("POST", path, user)).statusCode, 403);
  assert.equal((await run()).reason, "disabled");
  const limit = (n: number) =>
    s.db.query("UPDATE workspaces SET draft_daily_limit=$1 WHERE id=$2", [
      n,
      w,
    ]);
  await limit(1);
  let calls = 0;
  const probe = async () => {
    calls++;
    throw Error();
  };
  await generate(s.db, w, ticket, staff, probe);
  const source = await publish(s, admin, "Invoice", "Open Billing.");
  await generate(s.db, w, await create("Refund invoice"), staff, probe);
  assert.equal(calls, 0);
  const results = await Promise.all([run(), run(), run()]);
  assert.equal(results.filter((r) => r.reason === "budget").length, 2);
  assert.deepEqual(results.find((r) => r.action === "draft").sources, [
    source.id,
  ]);
  assert.equal(
    (await s.call("POST", path, await s.login("agent", "south"))).statusCode,
    404,
  );
  await limit(2);
  const stale = await generate(s.db, w, ticket, staff, async (data, signal) => {
    await s.call(
      "POST",
      "/v1/admin/articles",
      admin,
      { id: source.id, version: 2, action: "withdraw" },
      header(),
    );
    return simulated(data, signal);
  });
  assert.deepEqual(stale, { action: "abstain", reason: "stale" });
  await generate(s.db, w, ticket, staff, probe);
  assert.equal(calls, 0);
  assert.equal((await s.db.query("SELECT * FROM mail_outbox")).rowCount, 0);
});
