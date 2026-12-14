import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { publish } from "./articles.ts";
import type { Source } from "../../app/evidence.ts";
const labels = JSON.parse(readFileSync("evals/evidence.json", "utf8")) as [
  string,
  string | null,
  string?,
][];
const guides = {
  Invoices: "Download an invoice as a PDF copy.",
  "Sign in": "Choose Forgot password to reset your password via email link.",
  Preferences: "Change the interface language or time zone.",
  Alerts: "Turn off alerts and reminders.",
};
test("evidence retrieval scores labelled questions and sends only one public question and approved article fields to the boundary", async (t) => {
  const s = await staged(t);
  const admin = await s.login("admin"),
    agent = await s.login("agent"),
    user = await s.login();
  const create = async (body: string, subject = "Question") =>
    (
      await s.call(
        "POST",
        "/v1/me/tickets",
        user,
        { subject, body },
        { "idempotency-key": randomUUID() },
      )
    ).json().id;
  const post = (id: string, who = agent, extra = {}) =>
    s.call("POST", "/v1/agent/tickets/" + id + "/evidence", who, extra);
  const sources: Record<string, Source> = {};
  for (const [title, body] of Object.entries(guides)) {
    const record = await publish(s, admin, title, body);
    sources[title] = { title, body, id: record.id, revision: 1 };
  }
  await publish(
    s,
    await s.login("admin", "south"),
    "Invoices",
    "Other workspace invoice.",
  );
  for (const vague of [
    "Where do I open it?",
    "Can I update this?",
    "Show me how to download",
    "What do I click?",
  ]) {
    const result = await post(await create(vague));
    assert.deepEqual(result.json(), {
      action: "abstain",
      reason: "insufficient",
    });
  }
  let hits = 0,
    declined = 0;
  for (const [question, title, reason] of labels) {
    const result = (await post(await create(question))).json();
    if (!title) {
      assert.deepEqual(result, { action: "abstain", reason });
      declined++;
      continue;
    }
    assert.deepEqual(
      result.payload,
      { question, sources: [sources[title]] },
      question,
    );
    hits++;
  }
  t.diagnostic(
    "Recall " +
      hits +
      "/" +
      labels.filter((row) => row[1]).length +
      ", abstentions " +
      declined,
  );
  const id = await create("Earlier text", "Do not include subject");
  const path = "/v1/agent/tickets/" + id;
  const key = () => ({ "idempotency-key": randomUUID() });
  await s.call(
    "POST",
    "/v1/me/tickets/" + id + "/replies",
    user,
    { body: "Invoice" },
    key(),
  );
  assert.equal(
    (
      await s.call(
        "POST",
        path + "/notes",
        agent,
        { body: "Hidden refund discussion" },
        { ...key(), "if-match": '"2"' },
      )
    ).statusCode,
    201,
  );
  assert.deepEqual((await post(id)).json(), {
    action: "evidence",
    ticketVersion: 3,
    payload: { question: "Invoice", sources: [sources.Invoices] },
  });
  assert.equal((await post(id, user)).statusCode, 403);
  assert.equal(
    (await post(id, await s.login("agent", "south"))).statusCode,
    404,
  );
  assert.equal(
    (await post(id, agent, { question: "Override" })).statusCode,
    400,
  );
  assert.equal(
    (await post(await create("Invoice", "Private advice"))).json().reason,
    "restricted",
  );
  await s.call(
    "POST",
    "/v1/admin/articles",
    admin,
    { id: sources.Invoices.id, version: 2, action: "withdraw" },
    key(),
  );
  assert.deepEqual((await post(id)).json(), {
    action: "abstain",
    reason: "no_match",
  });
  for (let i = 1; i <= 4; i++)
    await publish(s, admin, "Invoice option " + i, "Open billing.");
  assert.equal((await post(id)).json().payload.sources.length, 3);
  assert.equal((await s.db.query("SELECT * FROM mail_outbox")).rowCount, 0);
});
