import type { Pool } from "pg";
import { tx } from "../app/database.ts";

export function seed(pool: Pool) {
  return tx(pool, async (c) => {
    for (const [slug, name] of [
      ["north", "North Studio"],
      ["south", "South Workshop"],
    ]) {
      await c.query(
        "INSERT INTO workspaces(slug,name) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [slug, name],
      );
      for (const [role, who] of [
        ["admin", "Robin"],
        ["agent", "Alex"],
        ["requester", "Maya"],
      ]) {
        await c.query(
          `INSERT INTO members(workspace_id,email,name,role)
          SELECT id,$2,$3,$4 FROM workspaces WHERE slug=$1 ON CONFLICT DO NOTHING`,
          [slug, role + "@" + slug + ".example", who, role],
        );
      }
    }
  });
}
