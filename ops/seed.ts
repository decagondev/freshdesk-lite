import type { Pool } from "pg";
import { tx } from "../app/database.ts";

export function seed(pool: Pool, release: "W0" | "current" = "current") {
  return tx(pool, async (c) => {
    for (const [slug, name] of [
      ["north", "North Studio"],
      ["south", "South Workshop"],
    ]) {
      await c.query(
        "INSERT INTO workspaces(slug,name) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [slug, name],
      );
      if (release === "current" && slug === "north") {
        await c.query(
          `INSERT INTO mailboxes(workspace_id,address,sender) SELECT id,'help@pilot.north.example','help@pilot.north.example' FROM workspaces WHERE slug='north' ON CONFLICT DO NOTHING`,
        );
        await c.query(
          "INSERT INTO mailbox_routes SELECT address,workspace_id,address FROM mailboxes WHERE address='help@pilot.north.example' ON CONFLICT DO NOTHING",
        );
      }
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
