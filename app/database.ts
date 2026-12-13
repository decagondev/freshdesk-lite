import pg, { type Pool, type PoolClient } from "pg";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

export function database(
  url = process.env.DESK_DATABASE_URL,
  schema = "public",
) {
  if (!url || !/^[a-z][a-z0-9_]*$/.test(schema))
    throw Error("Configure DESK_DATABASE_URL or run npm run stage");
  const pool = new pg.Pool({
    connectionString: url,
    options: "-c search_path=" + schema,
    connectionTimeoutMillis: 3000,
  });
  pool.on("error", () => console.error("Database connection interrupted"));
  return pool;
}

export async function tx<T>(
  pool: Pool,
  work: (c: PoolClient) => Promise<T>,
): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await work(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}

const dir = new URL("../db/", import.meta.url);
const changes = readdirSync(dir)
  .filter((f) => /^\d{3}_[a-z_]+\.sql$/.test(f))
  .sort()
  .map((name) => {
    const sql = readFileSync(new URL(name, dir), "utf8");
    return {
      name,
      sql,
      checksum: createHash("sha256")
        .update(sql.replaceAll("\r\n", "\n"))
        .digest("hex"),
    };
  });
if (!changes.length) throw Error("No migrations");

export function migrate(pool: Pool) {
  return tx(pool, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(472981)");
    await c.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz DEFAULT now())",
    );
    for (const { name, sql, checksum } of changes) {
      const old = (
        await c.query("SELECT checksum FROM schema_migrations WHERE name=$1", [
          name,
        ])
      ).rows[0];
      if (old && old.checksum !== checksum)
        throw Error("Changed migration " + name);
      if (!old) {
        await c.query(sql);
        await c.query(
          "INSERT INTO schema_migrations(name,checksum) VALUES ($1,$2)",
          [name, checksum],
        );
      }
    }
  });
}

export async function ready(pool: Pool) {
  const result = await pool.query(
    "SELECT name,checksum FROM schema_migrations",
  );
  const found = new Map(result.rows.map((r) => [r.name, r.checksum]));
  return changes.every((m) => found.get(m.name) === m.checksum);
}
