import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync, rmSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import { cpus, release } from "node:os";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { database, ready } from "../../app/database.ts";
import {
  localObjects,
  digest,
  type Stored,
  type ObjectStore,
} from "../../app/files/storage.ts";
import { staged } from "./session.ts";
import { integration } from "./client.ts";
import { interrupt, resume, roles, type Checkpoint } from "./correspondence.ts";
import { base, pg, manifest } from "./snapshot.ts";

type Session = Awaited<ReturnType<typeof staged>>;
async function objects(db: Pool, store: ObjectStore) {
  const { rows } = await db.query<Stored>(
    "SELECT * FROM private_objects ORDER BY id",
  );
  assert.equal(rows.length, 4);
  return Promise.all(
    rows.map(async (info) => {
      const bytes = await store.read(info);
      assert.equal(digest(bytes), info.digest);
      return { info, bytes };
    }),
  );
}
async function load(s: Session, ids: Checkpoint) {
  await s.db.query(
    `WITH batch AS (
 INSERT INTO tickets(workspace_id,number,requester_id,subject)
 SELECT workspace_id,n,requester_id,'Synthetic '||n FROM tickets CROSS JOIN generate_series(3,10000)n WHERE id=$1
 RETURNING workspace_id,id,requester_id)
 INSERT INTO messages(workspace_id,ticket_id,author_id,visibility,seq,body)
 SELECT workspace_id,id,requester_id,'public',1,'Example' FROM batch`,
    [ids.portal],
  );
  await s.db.query(
    "UPDATE workspaces SET last_ticket=10000 WHERE slug='north'; ANALYZE tickets; ANALYZE messages; ANALYZE service_changes",
  );
}
async function latency(s: Session, ids: Checkpoint) {
  const url = await s.app.listen({ host: "127.0.0.1", port: 0 });
  const samples = { queue: [] as number[], timeline: [] as number[] };
  const cookies = [];
  for (let i = 0; i < 10; i++)
    cookies.push(await s.login(i % 2 ? "agent" : "admin"));
  await Promise.all(
    cookies.map(async (cookie, i) => {
      for (let n = 0; n < 10; n++) {
        for (const name of ["queue", "timeline"] as const) {
          const path = name === "queue" ? "" : "/" + ids.mail;
          const start = performance.now();
          const r = await fetch(url + "/v1/agent/tickets" + path, {
            headers: { cookie },
          });
          const result = await r.json();
          samples[name].push(performance.now() - start);
          assert.equal(r.status, 200);
          if (name === "queue")
            assert.equal(result.counts.all, i % 2 ? 1 : 10000);
          else {
            assert.equal(result.id, ids.mail);
            assert.equal(result.messages.length, 2);
          }
        }
      }
    }),
  );
  function stat(times: number[]) {
    assert.equal(times.length, 100);
    times.sort((a, b) => a - b);
    const p95 = Math.ceil(times[94]);
    assert.ok(p95 < 1000, "p95 " + p95 + " ms");
    return p95;
  }
  return { queue: stat(samples.queue), timeline: stat(samples.timeline) };
}
test("W7 restore database, documents and pending workers in isolation and rerun scope and latency checks", async (t) => {
  const root = realpathSync(".local");
  const temp = mkdtempSync(join(root, "w7-synthetic-"));
  t.after(() => {
    const checked = realpathSync(temp);
    assert.equal(dirname(checked), root);
    assert.ok(checked.startsWith(join(root, "w7-synthetic-")));
    rmSync(checked, { recursive: true, force: true });
  });
  const s = await staged(t, localObjects(join(temp, "original")));
  const ids = await interrupt(s);
  const initial = await integration(s).issue(
    await s.login("admin"),
    ["read"],
    ids.team,
  );
  await roles(s, ids, initial.credential, false);
  await integration(s).manage(await s.login("admin"), {
    id: initial.id,
    action: "revoke",
    version: 1,
  });
  await load(s, ids);
  const before = await latency(s, ids);
  const { db } = s;
  const schema = (await db.query("SELECT current_schema() AS name")).rows[0]
    .name;
  assert.match(schema, /^test_[a-f0-9]{32}$/);
  const baseline = await manifest(db);
  assert.equal(baseline.tickets.count, 10000);
  assert.equal(baseline.local_change_receipts.count, 1);
  assert.equal(baseline.simulated_deliveries.count, 1);
  const snapshot = await objects(db, s.store);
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
  const name = "w7_" + randomUUID().replaceAll("-", "");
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
    const store = localObjects(join(temp, "restored"));
    for (const { info, bytes } of snapshot) await store.publish(info, bytes);
    assert.deepEqual(await manifest(copy), baseline);
    assert.ok(await ready(copy));
    const restored = await objects(copy, store);
    assert.deepEqual(
      restored.map((r) => digest(r.bytes)),
      snapshot.map((r) => digest(r.bytes)),
    );
    const restoreMs = Math.ceil(performance.now() - start);
    assert.ok(restoreMs < 60000);
    await copy.query("TRUNCATE sessions,login_challenges,document_grants");
    await copy.query(
      "ANALYZE tickets; ANALYZE messages; ANALYZE service_changes",
    );
    const r = await staged(t, store, copy);
    const recovery = await resume(r, ids);
    const after = await latency(r, ids);
    const report = {
      node: process.version,
      os: release(),
      platform: process.platform,
      cpu: cpus()[0].model,
      postgres: (await db.query("SHOW server_version")).rows[0].server_version,
      restoreMs,
      tables: Object.keys(baseline).length,
      objects: restored.length,
      tickets: baseline.tickets.count,
      readers: 10,
      before,
      after,
      recovery,
      externalDelivery: false,
    };
    writeFileSync(".local/w7-results.json", JSON.stringify(report, null, 2));
    t.diagnostic(JSON.stringify(report));
  } finally {
    await copy.end();
    assert.match(name, /^w7_[a-f0-9]{32}$/);
    await db.query("DROP DATABASE " + name);
  }
});
