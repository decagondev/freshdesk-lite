import { database } from "../app/database.ts";
import { cleanup } from "../app/files/objects.ts";
const [slug, action] = process.argv.slice(2);
if (
  !["north", "south"].includes(slug) ||
  !["summary", "cleanup"].includes(action)
)
  throw Error("Choose north or south and summary or cleanup.");
const db = database();
try {
  const {
    rows: [workspace],
  } = await db.query("SELECT id FROM workspaces WHERE slug=$1", [slug]);
  if (!workspace) throw Error("Run staging first.");
  if (action === "cleanup")
    console.log(
      "Expired reservations removed",
      await cleanup(db, workspace.id),
    );
  const {
    rows: [stats],
  } = await db.query(
    `SELECT count(*) FILTER(WHERE completed_at IS NULL)::int AS incomplete,
 count(*) FILTER(WHERE completed_at IS NOT NULL AND message_id IS NULL)::int AS staged,
 count(*) FILTER(WHERE message_id IS NOT NULL)::int AS referenced,
 count(*) FILTER(WHERE expires_at<=now() AND message_id IS NULL)::int AS expired
 FROM private_objects WHERE workspace_id=$1`,
    [workspace.id],
  );
  console.log(stats);
} finally {
  await db.end();
}
