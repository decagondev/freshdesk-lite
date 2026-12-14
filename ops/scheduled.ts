import { prepareWarnings } from "../app/deadlines/warnings.ts";
import { database } from "../app/database.ts";
import { executeWaiting } from "../app/schedule/apply.ts";
import { runNext } from "../app/schedule/queue.ts";
const [slug] = process.argv.slice(2);
if (!["north", "south"].includes(slug)) throw Error("Choose north or south.");
const db = database();
try {
  const {
    rows: [w],
  } = await db.query("SELECT id FROM workspaces WHERE slug=$1", [slug]);
  if (!w) throw Error("Run staging first.");
  console.log("Deadline alerts", await prepareWarnings(db, w.id));
  const results: string[] = [];
  for (let i = 0; i < 25; i++) {
    const result = await runNext(db, w.id, executeWaiting);
    if (!result) break;
    results.push(result);
  }
  console.log(slug, results.length, "processed", results);
} finally {
  await db.end();
}
