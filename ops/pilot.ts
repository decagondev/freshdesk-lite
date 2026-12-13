import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync, readFileSync } from "node:fs";
import { chromium, firefox, webkit } from "@playwright/test";

for (const engine of [chromium, firefox, webkit]) {
  if (!existsSync(engine.executablePath()))
    throw Error(
      "Install the pilot browsers with npx playwright install chromium firefox webkit before running the pilot.",
    );
}

function run(path: string) {
  return execFileSync(
    process.execPath,
    ["--test", "--test-reporter=spec", path],
    {
      env: { ...process.env, PORTAL_MATRIX: "1" },
      stdio: ["ignore", "inherit", "inherit"],
    },
  );
}
run("tests/journeys/pilot.test.ts");
run("tests/service/pilot.drill.ts");
const report = JSON.parse(readFileSync(".local/pilot-timings.json", "utf8"));
const engines: Record<string, string> = {};
for (const engine of [chromium, firefox, webkit]) {
  const browser = await engine.launch();
  engines[engine.name()] = browser.version();
  await browser.close();
}
writeFileSync(
  ".local/portal-pilot.json",
  JSON.stringify(
    { ...report, engines, generated: new Date().toISOString() },
    null,
    2,
  ),
);
console.log("W1 pilot passed. Report in .local/portal-pilot.json");
