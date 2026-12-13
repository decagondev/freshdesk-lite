import { parseEnv } from "node:util";
import { readFileSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { database, migrate } from "../app/database.ts";
import { seed } from "./seed.ts";

mkdirSync(".local", { recursive: true });
const file = ".local/staging.env";
if (!existsSync(file)) {
  const password = randomBytes(24).toString("hex");
  writeFileSync(
    file,
    `DESK_DB_PASSWORD=${password}\nDESK_DATABASE_URL=postgres://desk:${password}@127.0.0.1:55437/desk\n`,
    { flag: "wx", mode: 0o600 },
  );
}
const config = parseEnv(readFileSync(file, "utf8"));
const url = config.DESK_DATABASE_URL;
if (url !== `postgres://desk:${config.DESK_DB_PASSWORD}@127.0.0.1:55437/desk`)
  throw Error("Staging only");
const stop = process.argv.includes("--stop");
execFileSync(
  "docker",
  [
    "compose",
    "--env-file",
    file,
    ...(stop ? ["stop"] : ["up", "--wait", "-d", "db"]),
  ],
  { stdio: "inherit", env: { ...process.env, ...config } },
);
if (!stop) {
  const pool = database(url);
  try {
    await migrate(pool);
    await seed(pool);
    console.log("Local staging ready. Run npm run serve.");
  } finally {
    await pool.end();
  }
}
