import { database } from "../app/database.ts";
const [workspace, mode] = process.argv.slice(2);
if (
  !["north", "south"].includes(workspace) ||
  !["off", "simulated", "outage"].includes(mode)
)
  throw Error("Use a local workspace and off, simulated or outage.");
const db = database();
try {
  const result = await db.query(
    "UPDATE workspaces SET screenshot_mode=$2 WHERE slug=$1",
    [workspace, mode],
  );
  if (!result.rowCount) throw Error("Run staging first");
  console.log(workspace, "screenshots", mode);
} finally {
  await db.end();
}
