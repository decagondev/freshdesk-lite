import { test } from "node:test";
import assert from "node:assert/strict";
import { base, pg, manifest } from "./snapshot.ts";
import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { cpus, release } from "node:os";
import type { Pool } from "pg";
import { database, ready } from "../../app/database.ts";
import { dispatchNotice } from "../../app/notifications.ts";
import { journey } from "../journeys/browser.ts";
import { desks } from "../journeys/desks.ts";

async function restore(db: Pool) {
  const schema = (await db.query("SELECT current_schema() AS name")).rows[0]
    .name;
  assert.match(schema, /^test_[a-f0-9]{32}$/);
  const before = await manifest(db);
  assert.equal(before.ticket_answers.count, 4);
  assert.equal(before.simulated_deliveries.count, 8);
  const archive = pg([
    "pg_dump",
    "-U",
    "desk",
    "-Fc",
    "-n",
    schema,
    "-d",
    "desk",
  ]);
  const name = "w6_" + randomUUID().replaceAll("-", "");
  await db.query("CREATE DATABASE " + name + " TEMPLATE template0");
  const restored = database(base + name, schema);
  try {
    const started = performance.now();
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
      archive,
    );
    assert.deepEqual(await manifest(restored), before);
    assert.ok(await ready(restored));
    const ms = Math.round(performance.now() - started);
    assert.ok(ms < 60000);
    await restored.query("TRUNCATE sessions,login_challenges");
    assert.equal(await dispatchNotice(restored), null);
    const rows = (
      await restored.query(`SELECT w.slug,t.status,tt.name,count(a.field_id)::int AS fields FROM workspaces w
 JOIN tickets t ON t.workspace_id=w.id JOIN ticket_types tt ON (tt.workspace_id,tt.id)=(w.id,t.type_id)
 JOIN ticket_answers a ON (a.workspace_id,a.ticket_id)=(w.id,t.id) GROUP BY w.slug,t.status,tt.name ORDER BY w.slug`)
    ).rows;
    assert.deepEqual(rows, [
      { slug: "north", status: "open", name: "Product support", fields: 2 },
      { slug: "south", status: "open", name: "Incident", fields: 2 },
    ]);
    return {
      tables: Object.keys(before).length,
      ms,
      answers: before.ticket_answers.count,
      deliveries: before.simulated_deliveries.count,
    };
  } finally {
    await restored.end();
    assert.match(name, /^w6_[a-f0-9]{32}$/);
    await db.query("DROP DATABASE " + name);
  }
}

async function measure(
  s: Awaited<ReturnType<typeof journey>>,
  ids: string[],
  type_id: string,
  configured: boolean,
  cookies: string[],
) {
  const samples: { queue: number[]; timeline: number[] } = {
    queue: [],
    timeline: [],
  };
  await Promise.all(
    cookies.map(async (cookie, reader) => {
      for (let i = 0; i < 10; i++) {
        for (const route of ["queue", "timeline"] as const) {
          const suffix =
            route === "timeline"
              ? "/" + ids[reader * 900 + i]
              : configured
                ? "?type=" + type_id
                : "";
          const start = performance.now();
          const response = await fetch(s.base + "/v1/agent/tickets" + suffix, {
            headers: { cookie },
          });
          const data = await response.json();
          samples[route].push(performance.now() - start);
          assert.equal(response.status, 200);
          if (route === "queue") assert.equal(data.counts.all, 10000);
          else {
            assert.equal(data.fields[0].value, "screen");
            assert.equal(data.messages[0].body, "Sample text");
          }
        }
      }
    }),
  );
  function stats(values: number[]) {
    values.sort((a, b) => a - b);
    assert.equal(values.length, 100);
    const result = {
      n: values.length,
      p95ms: Math.ceil(values[94]),
      maxMs: Math.ceil(values[99]),
    };
    assert.ok(values[94] < 1000, JSON.stringify(result));
    return result;
  }
  return { queue: stats(samples.queue), timeline: stats(samples.timeline) };
}

test("W6 restore both configured desks and repeat the W1 budget", async (t) => {
  const s = await journey(t);
  const run = await desks(s);
  const backup = await restore(s.db);
  const desk = run.desks[0];
  const { rows } = await s.db.query(
    `WITH created AS (
 INSERT INTO tickets(workspace_id,requester_id,subject,number,type_id,form_version)
 SELECT w.id,m.id,'Sample request '||n,n,$1,$2 FROM workspaces w JOIN members m ON m.workspace_id=w.id CROSS JOIN generate_series(2,10000)n
 WHERE w.slug='north' AND m.role='requester' RETURNING *),
 entered AS (INSERT INTO ticket_answers(workspace_id,ticket_id,field_id,form_version,value) SELECT workspace_id,id,$3,$2,'"screen"'::jsonb FROM created)
 INSERT INTO messages(workspace_id,ticket_id,author_id,seq,visibility,body)
 SELECT workspace_id,id,requester_id,1,'public','Sample text' FROM created RETURNING ticket_id`,
    [desk.type_id, desk.version, desk.field],
  );
  await s.db.query(
    "UPDATE workspaces SET last_ticket=10000 WHERE slug='north'; ANALYZE tickets; ANALYZE messages; ANALYZE ticket_answers",
  );
  const ids = rows.map((r) => r.ticket_id);
  const cookies: string[] = [];
  for (let i = 0; i < 10; i++) cookies.push(await s.login("agent"));
  const configured = await measure(s, ids, desk.type_id, true, cookies);
  await run.reset();
  const defaults = await measure(s, ids, desk.type_id, false, cookies);
  const report = {
    node: process.version,
    platform: process.platform,
    os: release(),
    cpu: cpus()[0].model,
    postgres: (await s.db.query("SHOW server_version")).rows[0].server_version,
    browsers: s.browser.version(),
    tickets: 10000,
    readers: cookies.length,
    backup,
    configured,
    defaults,
    externalDelivery: false,
  };
  writeFileSync(".local/w6-results.json", JSON.stringify(report, null, 2));
  t.diagnostic(JSON.stringify(report));
});
