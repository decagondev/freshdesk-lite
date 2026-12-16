import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { cpus, release } from "node:os";
import type { Pool } from "pg";
import { expect } from "@playwright/test";
import { database, ready } from "../../app/database.ts";
import { journey } from "../journeys/browser.ts";
import { pilot } from "../journeys/portal-pilot.ts";
import { base, manifest, pg } from "./snapshot.ts";
import { staged } from "./session.ts";
import { caseStage } from "./case-pair.ts";
import {
  profiles,
  switches,
  configure,
  inspect,
  disable,
  type Stage,
  type Scenario,
} from "./optional.ts";

async function fill(db: Pool, c: Scenario) {
  await db.query(
    `WITH batch AS (
    INSERT INTO tickets(workspace_id,number,requester_id,subject,created_at,updated_at)
    SELECT t.workspace_id,n,t.requester_id,'Synthetic '||n,'2020-01-01','2020-01-01'
    FROM tickets t JOIN workspaces w ON t.workspace_id=w.id
    CROSS JOIN LATERAL generate_series(w.last_ticket+1,10000)n WHERE t.id=$1
    RETURNING workspace_id,id,requester_id)
    INSERT INTO messages(workspace_id,ticket_id,author_id,visibility,seq,body)
    SELECT workspace_id,id,requester_id,'public',1,'Question' FROM batch`,
    [c.id],
  );
  await db.query(
    "UPDATE workspaces SET last_ticket=10000 WHERE slug='north'; ANALYZE tickets; ANALYZE messages; ANALYZE service_changes",
  );
}
async function load(s: Stage, url: string, c: Scenario) {
  const samples = { queue: [] as number[], timeline: [] as number[] };
  const cookies = [];
  for (let i = 0; i < 10; i++)
    cookies.push(await s.login(i % 2 ? "agent" : "admin"));
  await Promise.all(
    cookies.map(async (cookie) => {
      for (let i = 0; i < 10; i++)
        for (const key of ["queue", "timeline"] as const) {
          const endpoint =
            url + "/v1/agent/tickets" + (key === "queue" ? "" : "/" + c.id);
          const start = performance.now();
          const res = await fetch(endpoint, { headers: { cookie } });
          const data = await res.json();
          samples[key].push(performance.now() - start);
          assert.equal(res.status, 200);
          if (key === "queue")
            assert.equal(data.counts.all, c.merge ? 9999 : 10000);
          else assert.equal(data.id, c.id);
        }
    }),
  );
  function p95(times: number[]) {
    assert.equal(times.length, 100);
    const ms = Math.ceil(times.sort((a, b) => a - b)[94]);
    assert.ok(ms < 1000, "p95 " + ms + " ms");
    return ms;
  }
  return { queue: p95(samples.queue), timeline: p95(samples.timeline) };
}

async function browser(t: TestContext, s: Stage, c: Scenario, off = false) {
  const b = await journey(t, undefined, {}, s);
  try {
    const page = await b.browser.newPage({
      viewport: { width: 380, height: 820 },
    });
    await b.signIn(page, "agent");
    await page.goto(b.base + "/?ticket=" + c.id);
    await expect(page.locator(".properties")).toBeVisible();
    const { cases } = switches(c.profile);
    await expect(
      page.getByText("Review a duplicate", { exact: true }),
    ).toHaveCount(!off && cases.merges ? 1 : 0);
    await expect(
      page.getByText("Related requests", { exact: true }),
    ).toHaveCount(!off && cases.links ? 1 : 0);
    await page.close();
    const metrics = await load(s, b.base, c);
    if (off && c.profile === "combined") await pilot(b, 10001);
    return metrics;
  } finally {
    await b.browser.close();
    await s.app.close();
  }
}
async function snapshot(db: Pool) {
  return {
    tables: await manifest(db),
    sequence: (
      await db.query(
        "SELECT last_value,is_called FROM simulated_tracker_number",
      )
    ).rows,
  };
}

const results = [] as object[];
for (const profile of profiles)
  test("W8 restore " + profile, async (t) => {
    const { cases } = switches(profile);
    const s = await caseStage(t, cases),
      { db } = s;
    const c = await configure(s, profile);
    const measures = await inspect(s, c);
    await fill(db, c);
    const before = await browser(t, s, c);
    const schema = (await db.query("SELECT current_schema() AS name")).rows[0]
      .name;
    assert.match(schema, /^test_[a-f0-9]{32}$/);
    const baseline = await snapshot(db);
    assert.equal(baseline.tables.tickets.count, 10000);
    const backup = pg([
      "pg_dump",
      "-U",
      "desk",
      "-Fc",
      "-n",
      schema,
      "-d",
      "desk",
    ]);
    const name = "w8_" + randomUUID().replaceAll("-", "");
    await db.query("CREATE DATABASE " + name + " TEMPLATE template0");
    const copy = database(base + name, schema);
    try {
      const start = performance.now();
      pg(
        [
          "pg_restore",
          "-U",
          "desk",
          "--exit-on-error",
          "--single-transaction",
          "-d",
          name,
        ],
        backup,
      );
      assert.deepEqual(await snapshot(copy), baseline);
      assert.ok(await ready(copy));
      const restoreMs = Math.ceil(performance.now() - start);
      assert.ok(restoreMs < 60000);
      await copy.query(
        "TRUNCATE sessions,login_challenges,document_grants; ANALYZE tickets; ANALYZE messages; ANALYZE service_changes",
      );
      const restored = await staged(t, undefined, copy, undefined, cases);
      assert.deepEqual(await inspect(restored, c), measures);
      await restored.app.close();
      const surveyHistory = async () =>
        (
          await copy.query(
            `SELECT CASE WHEN answered_at IS NULL THEN to_jsonb(s)-'invalidated_at' ELSE to_jsonb(s) END AS record FROM surveys s ORDER BY id`,
          )
        ).rows;
      const answers = await surveyHistory();
      const reset = await staged(t, undefined, copy);
      await disable(reset, c);
      assert.deepEqual(await surveyHistory(), answers);
      assert.equal(
        (
          await copy.query(
            "SELECT 1 FROM surveys WHERE answered_at IS NULL AND invalidated_at IS NULL",
          )
        ).rowCount,
        0,
      );
      const preserved = await manifest(copy);
      for (const key of [
        "tickets",
        "messages",
        "service_intervals",
        "case_merges",
        "case_links",
        "tracker_events",
        "simulated_tracker",
        "internal_revisions",
        "suggestion_ratings",
        "action_presets",
        "routing_decisions",
        "ticket_answers",
      ]) {
        assert.ok(baseline.tables[key], key);
        assert.deepEqual(preserved[key], baseline.tables[key], key);
      }
      const after = await browser(t, reset, c, true);
      const row = {
        profile,
        tables: Object.keys(preserved).length,
        restoreMs,
        before,
        after,
        cancelled: c.pending,
        clocks: preserved.service_intervals.count,
      };
      results.push(row);
      t.diagnostic(JSON.stringify(row));
      if (results.length === profiles.length) {
        const report = {
          node: process.version,
          os: release(),
          cpu: cpus()[0].model.trim(),
          postgres: (await db.query("SHOW server_version")).rows[0]
            .server_version,
          tickets: 10000,
          readers: 10,
          externalDelivery: false,
          results,
        };
        writeFileSync(
          ".local/w8-results.json",
          JSON.stringify(report, null, 2),
        );
      }
    } finally {
      await copy.end();
      assert.match(name, /^w8_[a-f0-9]{32}$/);
      await db.query("DROP DATABASE " + name);
    }
  });
