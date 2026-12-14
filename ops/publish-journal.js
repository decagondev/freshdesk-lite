import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { resolve } from "node:path";
import { readFileSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import {
  shouldPublish,
  bundle,
  closingWave,
  currentVersion,
  origin,
  verifyBundle,
} from "./journal-bundle.js";

const worker = "freshdesk-lite";

const wrangler = resolve("node_modules/wrangler/bin/wrangler.js");
function cf(...args) {
  return execFileSync(process.execPath, [wrangler, ...args, "--name", worker], {
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      CI: "true",
      WRANGLER_HIDE_BANNER: "true",
      WRANGLER_SEND_METRICS: "false",
    },
  });
}
const active = () =>
  currentVersion(JSON.parse(cf("deployments", "list", "--json")));
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const upload = (id, label) =>
  cf("versions", "deploy", id + "@100%", "--yes", "--message", label);
async function verify(path) {
  for (let retry = 0; ; retry++) {
    try {
      return await verifyBundle(path);
    } catch (e) {
      if (retry >= 3) throw e;
      await wait(3000 * (retry + 1));
    }
  }
}
export async function publishWave(number) {
  const snapshot = JSON.parse(
    readFileSync("site/content.js", "utf8")
      .trim()
      .slice("window.JOURNAL = ".length, -1),
  );
  const wave = closingWave(snapshot, number);
  if (!wave) return;
  const head = git("rev-parse", "HEAD");
  if (
    git("branch", "--show-current") !== "main" ||
    git("status", "--porcelain") ||
    git("rev-parse", "origin/main") !== head ||
    !git("log", "-1", "--format=%s").includes("from decagondev/" + number + "-")
  )
    throw Error("Expected the clean, merged wave tip on main.");
  const remote = execFileSync(
    "gh",
    ["api", "repos/decagondev/freshdesk-lite/commits/main", "--jq", ".sha"],
    { encoding: "utf8" },
  ).trim();
  if (remote !== head)
    throw Error("GitHub main changed. Refresh before release.");
  execFileSync(process.execPath, ["planning/board.js"], { stdio: "inherit" });
  mkdirSync(".local", { recursive: true });
  const lock = ".local/journal-publish.lock";
  writeFileSync(lock, head, { flag: "wx" });
  try {
    const label = "Static journal " + wave + " " + head;
    const previous = active();
    if (!shouldPublish(previous, label)) {
      console.log("Already published", wave, origin);
      return;
    }

    const build = bundle();
    const output = cf(
      "versions",
      "upload",
      "--assets",
      build.path,
      "--compatibility-date",
      "2026-12-14",
      "--keep-vars",
      "--message",
      label,
    );
    const id = output.match(/Worker Version ID:\s*([0-9a-f-]{36})/i)?.[1];
    if (!id || active().id !== previous.id)
      throw Error("Check uploaded version and active Worker before promotion.");
    const record = {
      wave,
      head,
      id,
      previous,
      sha256: build.hash,
      origin,
      bundle: build.path,
    };
    const save = (state) =>
      writeFileSync(
        ".local/journal-" + wave + ".json",
        JSON.stringify({ ...record, state }, null, 2),
      );
    save("uploaded");
    upload(id, label);
    try {
      if (active().id !== id) throw Error("Worker deployment changed.");
      await verify(build.path);
      save("verified");
      console.log("Verified journal", wave, id, origin);
    } catch (e) {
      if (active().id === id) {
        upload(previous.id, previous.label);
        save("reverted");
      }
      throw e;
    }
  } finally {
    unlinkSync(lock);
  }
}
