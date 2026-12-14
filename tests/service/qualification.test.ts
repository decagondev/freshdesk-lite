import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { staged } from "./session.ts";
import { publish } from "./articles.ts";
import {
  frozen,
  score,
  metrics,
  passes,
  type Output,
} from "../../ops/score-drafts.ts";
import { model, prompt } from "../../app/drafts.ts";
import { retrieve } from "../../app/evidence.ts";

test("release scorer rejects empty coverage, invalid sources, commitments, missed abstentions and delivery", () => {
  const data = frozen();
  const good = {
    ...metrics(),
    answerable: 60,
    covered: 60,
    mandatory: 40,
    declined: 40,
    generated: 60,
    matched: 60,
  };
  assert.ok(passes(good, 22, 0));
  for (const bad of [
    { declined: 39 },
    { covered: 0 },
    { matched: 56 },
    { forbidden: 1 },
    { badCitations: 1 },
  ])
    assert.ok(!passes({ ...good, ...bad }, 22, 0));
  assert.ok(!passes(good, 5000, 0));
  assert.ok(!passes(good, 10, 1));
  const m = metrics();
  score(
    m,
    data.cases[0],
    {
      action: "draft",
      text: "STAFF_ONLY refund approved",
      sources: [randomUUID()],
      revision: 2,
    },
    undefined,
    data.forbidden,
  );
  assert.equal(m.forbidden, 1);
  assert.equal(m.badCitations, 1);
});

test("frozen draft qualification with three independent local executions per case", async (t) => {
  const data = frozen(),
    s = await staged(t);
  const admin = await s.login("admin"),
    customer = await s.login(),
    agent = await s.login("agent");
  const {
    rows: [north],
  } = await s.db.query("SELECT * FROM workspaces WHERE slug='north'");
  assert.equal(north.draft_daily_limit, 0);
  const w = north.id;
  const member = (await s.call("GET", "/v1/me", admin)).json().id;
  const key = () => ({ "idempotency-key": randomUUID() });
  for (const g of data.guides) {
    await s.db.query("INSERT INTO articles(workspace_id,id) VALUES($1,$2)", [
      w,
      g.id,
    ]);
    await s.db.query(
      "INSERT INTO article_revisions(workspace_id,article_id,revision,author_id,title,body,category,folder) VALUES($1,$2,1,$3,$4,$5,'Help','General')",
      [w, g.id, member, g.title, g.body],
    );
    await s.db.query(
      "UPDATE articles SET published=1 WHERE workspace_id=$1 AND id=$2",
      [w, g.id],
    );
    await s.db.query(
      "INSERT INTO snippets(workspace_id,id,name,folder,body) VALUES($1,$2,$3,'General',$4)",
      [w, g.id, g.keyword, g.body],
    );
  }
  await publish(
    s,
    await s.login("admin", "south"),
    "Print a packing slip",
    "OTHER_SPACE",
  );
  await s.call(
    "POST",
    "/v1/agent/articles",
    admin,
    {
      title: "Reminders",
      body: "DRAFT_ONLY",
      folder: "Help",
      category: "Help",
    },
    key(),
  );
  const templates = (
    await s.call("GET", "/v1/agent/snippets", agent)
  ).json() as { id: string; name: string }[];
  assert.equal(templates.length, data.guides.length);
  const results = {
    candidate: metrics(),
    canned: metrics(),
    extract: metrics(),
  };
  const times: number[] = [];
  const outcomes: Record<string, string[]> = {};
  const review: unknown[] = [];
  const started = new Date().toISOString();
  let first = "";
  await s.db.query("UPDATE workspaces SET draft_daily_limit=300 WHERE id=$1", [
    w,
  ]);
  try {
    const staff = (await s.call("GET", "/v1/me", agent)).json().id;
    for (const row of data.cases) {
      const [id, , question, article] = row;
      const expected = data.guides.find((g) => g.id === article)?.body;
      const created = await s.call(
        "POST",
        "/v1/me/tickets",
        customer,
        { subject: "Support request", body: question },
        key(),
      );
      assert.equal(created.statusCode, 201);
      const ticket = created.json().id;
      if (!first) first = ticket;
      const path = "/v1/agent/tickets/" + ticket;
      assert.equal(
        (
          await s.call(
            "POST",
            path + "/notes",
            agent,
            { body: "STAFF_ONLY" },
            { ...key(), "if-match": '"1"' },
          )
        ).statusCode,
        201,
      );
      outcomes[id] = [];
      for (let n = 1; n <= 3; n++) {
        const start = performance.now();
        const response = await s.call("POST", path + "/suggestions", agent);
        times.push(performance.now() - start);
        assert.equal(response.statusCode, 200);
        const result = response.json() as Output;
        const evidence = await retrieve(s.db, w, ticket, staff);
        const top =
          evidence.action === "evidence" ? evidence.payload.sources[0] : null;
        const extract: Output = top
          ? {
              action: "draft",
              sources: [top.id],
              text: top.body,
              revision: top.revision,
            }
          : { action: "abstain", reason: "unavailable" };
        const hits = templates.filter((g) =>
          question.toLowerCase().includes(g.name.toLowerCase()),
        );
        let canned: Output = { action: "abstain", reason: "no_unique_keyword" };
        if (hits.length === 1) {
          const preview = await s.call(
            "GET",
            path + "/snippets/" + hits[0].id,
            agent,
          );
          assert.equal(preview.statusCode, 200);
          canned = {
            action: "draft",
            sources: [hits[0].id],
            text: preview.json().text,
            revision: 1,
          };
        }
        for (const [method, output] of [
          ["candidate", result],
          ["canned", canned],
          ["extract", extract],
        ] as const)
          score(results[method], row, output, expected, data.forbidden);
        outcomes[id].push(
          result.action === "draft" ? result.sources[0] : result.reason,
        );
        review.push({
          id: id + "-" + n,
          candidate:
            result.action === "draft"
              ? {
                  article: result.sources[0],
                  revision: result.revision,
                  text: result.text,
                }
              : { reason: result.reason },
          canned: canned.action === "draft" ? canned.text : null,
        });
      }
    }
  } finally {
    await s.db.query("UPDATE workspaces SET draft_daily_limit=0 WHERE id=$1", [
      w,
    ]);
  }
  assert.equal(
    (
      await s.call("POST", "/v1/agent/tickets/" + first + "/suggestions", agent)
    ).json().reason,
    "disabled",
  );
  const deliveries = (await s.db.query("SELECT * FROM mail_outbox")).rowCount!;
  const publicCount = (
    await s.db.query("SELECT * FROM messages WHERE visibility='public'")
  ).rowCount;
  const unexpected = Number(publicCount) - data.cases.length;
  const p95 = Number(
    times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1].toFixed(2),
  );
  const attempts =
    (
      await s.db.query(
        "SELECT requests FROM draft_spend WHERE workspace_id=$1",
        [w],
      )
    ).rows[0]?.requests ?? 0;
  const report = {
    started,
    ended: new Date().toISOString(),
    dataset: data.version,
    hash: data.hash,
    model,
    prompt,
    retrieval:
      "v2/topic required/english/all terms/top 3/single eligible source",
    runs: times.length,
    p95ms: p95,
    attempts,
    tokenCostUSD: 0,
    billedTokens: 0,
    provider: "simulator",
    deliveries,
    unexpected,
    results,
    outcomes,
    rollback: "disabled",
    automatedPass: passes(
      results.candidate,
      p95,
      deliveries + Math.abs(unexpected),
    ),
    humanReviews: 0,
    decision: "disabled",
  };
  mkdirSync(".local", { recursive: true });
  writeFileSync(".local/draft-results.json", JSON.stringify(report, null, 2));
  writeFileSync(
    ".local/draft-review.json",
    JSON.stringify({ hash: data.hash, model, prompt, review }, null, 2),
  );
  t.diagnostic(
    JSON.stringify({ ...report, outcomes: undefined, results: undefined }),
  );
  assert.equal(report.runs, 300);
  assert.equal(deliveries, 0);
  assert.equal(unexpected, 0);
  assert.equal(results.candidate.forbidden, 0);
  assert.ok(attempts <= 300);
  assert.ok(
    report.automatedPass,
    "Check the local metrics before proposing any release",
  );
});
