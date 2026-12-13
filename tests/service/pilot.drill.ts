import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { cpus, release } from "node:os";
import { staged } from "./session.ts";
import type { service } from "../../app/server.ts";

const previous = "83e2f017fb7af550bac662884c33de4e23ae120d";
const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8" }).trim();
test("W1 local HTTP budget, rollback and forward recovery", async (t) => {
  const { db, app, login } = await staged(t);
  const { rows } = await db.query(`WITH created AS (
 INSERT INTO tickets (workspace_id,requester_id,subject,number)
 SELECT w.id,m.id,'Sample request '||n,n FROM workspaces w JOIN members m ON m.workspace_id=w.id
 CROSS JOIN generate_series(1,10000) n WHERE w.slug='north' AND m.role='requester' RETURNING *)
 INSERT INTO messages(workspace_id,ticket_id,author_id,seq,visibility,body)
 SELECT workspace_id,id,requester_id,1,'public','Sample text' FROM created RETURNING ticket_id`);
  assert.equal(rows.length, 10000);
  await db.query("UPDATE workspaces SET last_ticket=10000 WHERE slug='north'");
  await db.query("ANALYZE tickets; ANALYZE messages");
  const pg = (await db.query("SHOW server_version")).rows[0].server_version;
  const cookies = [];
  for (let n = 0; n < 10; n++) cookies.push(await login("agent"));
  const base = await app.listen({ host: "127.0.0.1", port: 0 });
  const queue: number[] = [],
    timeline: number[] = [];
  await Promise.all(
    cookies.map(async (cookie, reader) => {
      for (let sample = 0; sample < 10; sample++) {
        for (const detail of [false, true]) {
          const path =
            "/v1/agent/tickets" +
            (detail ? "/" + rows[reader * 1000 + sample].ticket_id : "");
          const start = performance.now();
          const response = await fetch(base + path, { headers: { cookie } });
          const body = await response.json();
          (detail ? timeline : queue).push(performance.now() - start);
          assert.equal(response.status, 200);
          if (detail) assert.equal(body.messages[0].body, "Sample text");
          else assert.equal(body.counts.all, 10000);
        }
      }
    }),
  );
  function stats(values: number[]) {
    values.sort((a, b) => a - b);
    const p95 = values[Math.ceil(values.length * 0.95) - 1];
    assert.equal(values.length, 100);
    assert.ok(p95 < 1000, "Exceeded W1 budget at " + p95 + "ms");
    return {
      n: values.length,
      p95ms: Math.ceil(p95),
      maxMs: Math.ceil(values.at(-1)!),
    };
  }
  const timings = { queue: stats(queue), timeline: stats(timeline) };
  t.diagnostic(JSON.stringify(timings));
  // Replay the last pre-search build against the same isolated migrated schema.
  const dir = mkdtempSync(resolve(".local/rollback-"));
  execFileSync("tar", ["-xf", "-", "-C", dir], {
    input: execFileSync("git", [
      "archive",
      previous,
      "app",
      "db",
      "web",
      "package.json",
      "package-lock.json",
    ]),
  });
  execFileSync(
    process.execPath,
    [
      process.env.npm_execpath!,
      "ci",
      "--omit=dev",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
    ],
    { cwd: dir },
  );
  const old: { service: typeof service } = await import(
    pathToFileURL(resolve(dir, "app/server.ts")).href
  );
  const prior = old.service(db, previous);
  const url = "/v1/agent/tickets/" + rows[0].ticket_id;
  const headers = { cookie: cookies[0] };
  try {
    assert.deepEqual((await prior.inject("/ready")).json(), {
      ready: true,
      build: previous,
    });
    assert.equal((await prior.inject(url)).statusCode, 401);
    assert.equal(
      (await prior.inject({ url, headers })).json().messages[0].body,
      "Sample text",
    );
  } finally {
    await prior.close();
  }
  assert.equal((await app.inject("/ready")).statusCode, 200);
  assert.equal(
    (await app.inject({ url, headers })).json().messages[0].body,
    "Sample text",
  );
  const report = {
    revision: git("rev-parse", "HEAD"),
    modified: Boolean(git("status", "--porcelain")),
    os: process.platform + " " + release(),
    node: process.version,
    cpu: cpus()[0].model,
    postgres: pg,
    tickets: rows.length,
    readers: cookies.length,
    timings,
    rollback: previous,
    forwardRead: true,
  };
  writeFileSync(".local/pilot-timings.json", JSON.stringify(report));
});
