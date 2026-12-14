// Fixed W0 exercise. Use only freshly generated fixture databases and local tags.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import type { service } from "../app/server.ts";
import type { migrate } from "../app/database.ts";
import { database } from "../app/database.ts";
import { seed } from "./seed.ts";

const config = parseEnv(readFileSync(".local/staging.env", "utf8"));
const base = "postgres://desk:" + config.DESK_DB_PASSWORD + "@127.0.0.1:55437/";
assert.equal(config.DESK_DATABASE_URL, base + "desk");
function pgTool(args: string[], input?: Buffer) {
  return execFileSync(
    "docker",
    [
      "compose",
      "--env-file",
      ".local/staging.env",
      "exec",
      "-T",
      "db",
      ...args,
    ],
    { input, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, ...config } },
  );
}

async function release(tag: string, commit: string) {
  const git = (...args: string[]) =>
    execFileSync("git", args, { encoding: "utf8" }).trim();
  if (!git("tag", "--list", tag)) git("tag", tag, commit);
  const ref = "refs/tags/" + tag;
  assert.equal(git("rev-parse", ref + "^{commit}"), commit);
  const path = mkdtempSync(resolve(".local/releases/", tag + "-"));
  execFileSync("tar", ["-xf", "-", "-C", path], {
    input: execFileSync("git", [
      "archive",
      ref,
      "app",
      "db",
      "package.json",
      "package-lock.json",
    ]),
  });
  // Install exactly this release's packages. No inherited provider configuration.
  execFileSync(
    process.execPath,
    [
      process.env.npm_execpath!,
      "ci",
      "--ignore-scripts",
      "--no-fund",
      "--no-audit",
      "--omit=dev",
    ],
    { cwd: path },
  );
  const root = pathToFileURL(path + "/").href;
  const app: { service: typeof service } = await import(root + "app/server.ts");
  const db: { migrate: typeof migrate } = await import(
    root + "app/database.ts"
  );
  return { tag, service: app.service, migrate: db.migrate };
}
type Release = Awaited<ReturnType<typeof release>>;
async function probe(build: Release, db: Pool) {
  const app = build.service(db, build.tag); // no delivery port
  try {
    const base = await app.listen({ host: "127.0.0.1", port: 0 });
    const r = await fetch(base + "/ready");
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { build: build.tag, ready: true });
    assert.equal((await fetch(base + "/v1/me")).status, 401);
    return build.tag;
  } finally {
    await app.close();
  }
}
async function visibility(build: Release, db: Pool) {
  let code = "";
  const app = build.service(db, build.tag, async (m) => {
    code = m.code;
  });
  try {
    const visible: Record<string, string[]> = {};
    for (const workspace of ["north", "south"]) {
      const target = { workspace, email: "admin@" + workspace + ".example" };
      await app.inject({ method: "POST", url: "/v1/login", payload: target });
      const auth = await app.inject({
        method: "POST",
        url: "/v1/verify",
        payload: { ...target, code },
      });
      assert.equal(auth.statusCode, 200);
      const cookie = auth.cookies[0];
      const res = await app.inject({
        url: "/v1/admin/members",
        cookies: { [cookie.name]: cookie.value },
      });
      assert.equal(res.statusCode, 200);
      const rows = res.json();
      assert.equal(rows.length, 3);
      assert.ok(
        rows.every((r: { email: string }) =>
          r.email.endsWith("@" + workspace + ".example"),
        ),
      );
      visible[workspace] = rows.map((r: { id: string }) => r.id).sort();
    }
    return visible;
  } finally {
    await app.close();
  }
}

async function snapshot(db: Pool) {
  const rows = (
    await db.query(
      `SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`,
    )
  ).rows;
  const result: Record<string, { count: number; fingerprint: string }> = {};
  for (const { tablename } of rows) {
    assert.match(tablename, /^[a-z_]+$/);
    const {
      rows: [row],
    } = await db.query(`SELECT count(*)::integer AS count,
   md5(string_agg(to_jsonb(t)::text,',' ORDER BY to_jsonb(t)::text)) AS fingerprint FROM ${tablename} t`);
    result[tablename] = row;
  }
  return result;
}

mkdirSync(".local/releases", { recursive: true });
const previous = await release(
  "desk-w0-identity",
  "4cc59db6e965d79972d72ad37ef4f141a8f91186",
);
const current = await release(
  "desk-w0-audit",
  "cdc59139d2e638626c5a7dd401c872e7eaa2503d",
);
const root = database(base + "desk");
const owned = new Map<string, Pool>();
async function fresh() {
  const name = "rehearsal_" + randomUUID().replaceAll("-", "");
  await root.query("CREATE DATABASE " + name + " TEMPLATE template0");
  const pool = database(base + name);
  owned.set(name, pool);
  return { name, pool };
}
try {
  const { name, pool } = await fresh();
  await previous.migrate(pool);
  await seed(pool, "W0");
  const builds = [await probe(previous, pool)];
  await current.migrate(pool);
  builds.push(await probe(current, pool));
  const priorVisibility = await visibility(current, pool);
  const before = await snapshot(pool);
  const archive = pgTool(["pg_dump", "-U", "desk", "-Fc", "-d", name]);
  const start = performance.now();
  const restore = await fresh();
  assert.deepEqual(await snapshot(restore.pool), {});
  pgTool(
    [
      "pg_restore",
      "-U",
      "desk",
      "--exit-on-error",
      "--single-transaction",
      "-d",
      restore.name,
    ],
    archive,
  );
  const after = await snapshot(restore.pool);
  assert.deepEqual(after, before);
  // Verify old sessions were preserved by the archive, then discard them before serving.
  await restore.pool.query("TRUNCATE sessions,login_challenges");
  assert.deepEqual(await visibility(current, restore.pool), priorVisibility);
  const restored = await probe(current, restore.pool);
  const restoreMs = Math.round(performance.now() - start);
  builds.push(await probe(previous, restore.pool));
  assert.ok(restoreMs < 60000, "Local restore objective exceeded");
  const report = {
    time: new Date().toISOString(),
    builds,
    restored,
    restoreMs,
    externalDelivery: false,
    missingRows: 0,
    scope: "W0 synthetic data",
    rows: Object.fromEntries(
      Object.entries(before).map(([table, row]) => [table, row.count]),
    ),
  };
  writeFileSync(".local/recovery.json", JSON.stringify(report, null, 2));
  console.log(report);
} finally {
  for (const [name, pool] of owned) {
    await pool.end();
    assert.match(name, /^rehearsal_[a-f0-9]{32}$/);
    await root.query("DROP DATABASE " + name);
  }
  await root.end();
}
