import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import { database } from "../../app/database.ts";

export async function empty(t: TestContext) {
  const schema = "test_" + randomUUID().replaceAll("-", "");
  const db = database(undefined, schema);
  await db.query("CREATE SCHEMA " + schema);
  t.after(async () => {
    try {
      await db.query("DROP SCHEMA " + schema + " CASCADE");
    } finally {
      await db.end();
    }
  });
  return db;
}
