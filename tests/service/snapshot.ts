import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import type { Pool } from "pg";
const env = parseEnv(readFileSync(".local/staging.env", "utf8"));
export const base =
  "postgres://desk:" + env.DESK_DB_PASSWORD + "@127.0.0.1:55437/";
if (
  process.env.DESK_DATABASE_URL !== base + "desk" ||
  env.DESK_DATABASE_URL !== base + "desk"
)
  throw Error("Use the local compose database only.");
export function pg(args: string[], input?: Buffer) {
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
    {
      env: { ...process.env, ...env },
      input,
      timeout: 120000,
      maxBuffer: 64 * 1024 * 1024,
    },
  );
}
export async function manifest(db: Pool) {
  const result: Record<string, { count: number; digest: string }> = {};
  const tables = await db.query(
    "SELECT tablename FROM pg_tables WHERE schemaname=current_schema() ORDER BY tablename",
  );
  for (const { tablename } of tables.rows) {
    assert.match(tablename, /^[a-z_]+$/);
    result[tablename] = (
      await db.query(
        `SELECT count(*)::int AS count,md5(string_agg(to_jsonb(t)::text,',' ORDER BY to_jsonb(t)::text)) AS digest FROM ${tablename} t`,
      )
    ).rows[0];
  }
  return result;
}
