import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  writeFileSync,
  readdirSync,
  readFileSync,
  cpSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  closingWave,
  bundle,
  files,
  currentVersion,
  verifyBundle,
  shouldPublish,
} from "../ops/journal-bundle.js";

test("only the final product story with a current live handover can trigger publication", () => {
  const snap = {
    source: "GitHub issues and board",
    entries: [{ issue: 30 }],
    stories: [
      { wave: "W2", number: 30, status: "Done" },
      { wave: "W2", number: 29, status: "In Progress" },
      { wave: "D0", number: 94, status: "Done" },
      { wave: "Z0", number: 87, status: "Open" },
    ],
  };
  assert.equal(closingWave(snap, 30), null);
  snap.stories[1].status = "Done";
  assert.equal(closingWave(snap, 30), "W2");
  for (const id of [87, 94, 100]) assert.equal(closingWave(snap, id), null);
  assert.throws(() => closingWave(snap, 29));
  assert.throws(() => closingWave({ ...snap, source: "Merge history" }, 30));
  const label = "Static journal W2 " + "a".repeat(40);
  const active = currentVersion([
    {
      created_on: "2026-12-13",
      versions: [{ percentage: 100, version_id: "prior" }],
    },
    {
      created_on: "2026-12-14",
      versions: [{ percentage: 100, version_id: "current" }],
      annotations: { "workers/message": label },
    },
  ]);
  assert.equal(active.id, "current");
  assert.equal(shouldPublish(active, label), false);
  assert.equal(
    shouldPublish(active, "Static journal W3 " + "b".repeat(40)),
    true,
  );
  assert.throws(() =>
    shouldPublish({ id: "unrelated", label: "dashboard" }, label),
  );
  assert.throws(() => currentVersion([{ versions: [{ percentage: 50 }] }]));
});
test("only the ten approved files leave the local site and remote checks compare bytes", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "journal-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, "src");
  cpSync("site", source, { recursive: true });
  writeFileSync(join(source, ".env"), "test fixture");
  const content = join(source, "content.js");
  const snapshot = {
    source: "GitHub issues and board",
    entries: [1],
    stories: [1],
  };
  const save = () =>
    writeFileSync(
      content,
      "window.JOURNAL = " + JSON.stringify(snapshot) + ";",
    );
  save();
  const { path } = bundle(source, root);
  const list = readdirSync(path, {
    recursive: true,
    withFileTypes: true,
  }).filter((entry) => entry.isFile());
  assert.equal(list.length, 10);
  assert.ok(!list.some((e) => e.name === ".env"));
  await verifyBundle(
    path,
    async (url) =>
      new Response(
        readFileSync(
          join(source, new URL(url).pathname.slice(1) || "index.html"),
        ),
      ),
  );
  await assert.rejects(() =>
    verifyBundle(path, async () => new Response("wrong")),
  );
  snapshot.entries = ["test@north.example"];
  save();
  assert.throws(() => bundle(source, root), /Review/);
  assert.equal(files.length, 10);
});
test("post-MVP publication recognises each completed wave without widening non-product triggers", () => {
  for (const wave of ["W6", "W7", "W8", "W9", "Z0", "D0", "W60"]) {
    const snap = {
      source: "GitHub issues and board",
      entries: [{ issue: 88 }],
      stories: [
        { wave, number: 88, status: "Done" },
        { wave, number: 89, status: "Open" },
      ],
    };
    assert.equal(closingWave(snap, 88), null);
    snap.stories[1].status = "Done";
    const valid = ["W6", "W7", "W8"].includes(wave);
    assert.equal(closingWave(snap, 88), valid ? wave : null);
    const previous = {
      id: "test",
      label: "Static journal " + wave + " " + "f".repeat(40),
    };
    if (valid) assert.equal(shouldPublish(previous, "next"), true);
    else assert.throws(() => shouldPublish(previous, "next"));
  }
});
