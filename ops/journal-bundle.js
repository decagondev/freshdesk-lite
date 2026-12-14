import {
  readFileSync,
  lstatSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
} from "node:fs";
import { resolve, dirname } from "node:path";
import { createHash } from "node:crypto";

export const files = [
  "index.html",
  "mark.svg",
  "post.svg",
  "site.css",
  "site.js",
  "content.js",
  ...["answer", "queue", "request", "review"].map(
    (name) => "screens/" + name + ".png",
  ),
];
export function bundle(root = "site", base = ".local") {
  mkdirSync(base, { recursive: true });
  const path = mkdtempSync(resolve(base, "journal-"));
  const hash = createHash("sha256");
  for (const file of files) {
    const source = resolve(root, file);
    if (
      !lstatSync(source).isFile() ||
      lstatSync(dirname(source)).isSymbolicLink()
    )
      throw Error("Expected a regular journal file: " + file);
    const bytes = readFileSync(source);
    if (!bytes.length || bytes.length > 2 * 1024 * 1024)
      throw Error("Unexpected asset size: " + file);
    if (file === "content.js") {
      const text = bytes.toString();
      if (
        !text.startsWith("window.JOURNAL = ") ||
        !text.trimEnd().endsWith(";")
      )
        throw Error("Unexpected export");
      const data = JSON.parse(
        text.trimEnd().slice("window.JOURNAL = ".length, -1),
      );
      if (
        data.source !== "GitHub issues and board" ||
        !data.entries?.length ||
        !data.stories?.length
      )
        throw Error("Refresh the GitHub export");
      if (
        /[\w.+-]+@[\w.-]+\.\w+|(?:postgres(?:ql)?|file):\/\/|[A-Z]:[\\/]{1,2}Users|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{16,}|-----BEGIN [\w ]*PRIVATE KEY|Bearer \S{16,}/i.test(
          text,
        )
      )
        throw Error("Review journal content before publishing");
    }
    const dest = resolve(path, file);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
    hash.update(file).update(bytes);
  }
  return { path, hash: hash.digest("hex") };
}
export const origin = "https://freshdesk-lite.tomtarpeydev.workers.dev";
export function closingWave(snapshot, number) {
  const wave = snapshot.stories.find((s) => s.number === number)?.wave;
  if (!/^W[0-5]$/.test(wave ?? "")) return null;
  const same = snapshot.stories.filter((s) => s.wave === wave);
  if (same.some((s) => s.status !== "Done")) return null;
  if (
    snapshot.source !== "GitHub issues and board" ||
    snapshot.entries[0]?.issue !== number
  )
    throw Error("Only the current GitHub handover can publish");
  return wave;
}
export function currentVersion(history) {
  const current = [...history].sort(
    (a, b) => Date.parse(b.created_on) - Date.parse(a.created_on),
  )[0];
  if (current?.versions.length !== 1 || current.versions[0].percentage !== 100)
    throw Error("Review the active Worker traffic split");
  return {
    id: current.versions[0].version_id,
    label: current.annotations?.["workers/message"] ?? "",
  };
}
export async function verifyBundle(path, fetchFile = fetch) {
  for (const file of files) {
    const response = await fetchFile(
      origin + "/" + (file === "index.html" ? "" : file),
      { redirect: "error", signal: AbortSignal.timeout(12000) },
    );
    if (
      !response.ok ||
      !Buffer.from(await response.arrayBuffer()).equals(
        readFileSync(resolve(path, file)),
      )
    )
      throw Error("Remote journal mismatch: " + file);
  }
}

const first = "03d8bb57-dec3-4e07-86e6-66cc452d084f";
export function shouldPublish(previous, label) {
  if (previous.label === label) return false;
  if (
    previous.id !== first &&
    !/^Static journal W[0-5] [0-9a-f]{40}$/.test(previous.label)
  )
    throw Error("Unexpected Worker deployment. Review it before replacing.");
  return true;
}
