import { database } from "../app/database.ts";
const [slug, value] = process.argv.slice(2);
if (
  !["north", "south"].includes(slug) ||
  !/^([1-9]\d{0,2}|0|1000)$/.test(value)
)
  throw Error(
    "Supply north or south and a simulated daily request limit from 0 to 1000. Zero disables drafts.",
  );
const db = database();
try {
  const changed = await db.query(
    "UPDATE workspaces SET draft_daily_limit=$2 WHERE slug=$1",
    [slug, Number(value)],
  );
  if (!changed.rowCount) throw Error("Run staging first");
  console.log(slug, "simulated daily draft limit", value);
} finally {
  await db.end();
}
