import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const inputs = [
  "DEVLOG.md",
  "BUGS_AND_MITIGATIONS.md",
  "docs/quality.md",
  "docs/architecture.md",
  "planning/epics.psv",
  "planning/issues.json",
  "planning/stories.psv",
  "planning/waves.psv",
  "evals/thread.json",
  "evals/draft.json",
];
const fingerprint = async () =>
  (await Promise.all(inputs.map(async (f) => (await stat(f)).mtimeMs))).join(
    "/",
  );
const load = async () =>
  JSON.parse(
    (
      await promisify(execFile)(
        process.execPath,
        ["ops/site.js", "--github", "--json"],
        { timeout: 20000, maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      )
    ).stdout,
  );

export function feed(read = load, interval = 45000) {
  let last,
    pending,
    checked = 0,
    prior = "",
    failed = false;
  return async function refresh() {
    if (pending) return pending;
    pending = (async () => {
      try {
        const version = await fingerprint();
        if (Date.now() - checked >= interval || version !== prior) {
          prior = version;
          const value = await read();
          const json = JSON.stringify(value);
          last = {
            value,
            etag: '"' + createHash("sha256").update(json).digest("hex") + '"',
          };
          failed = false;
          checked = Date.now();
        }
      } catch {
        failed = true;
        checked = Date.now();
      }
      return { last, checked, failed };
    })();
    try {
      return await pending;
    } finally {
      pending = null;
    }
  };
}

const types = {
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  svg: "image/svg+xml",
  png: "image/png",
};
export function preview(current = feed()) {
  return createServer(async (req, res) => {
    const host = "127.0.0.1:" + req.socket.localPort;
    if (
      req.headers.host !== host ||
      req.method !== "GET" ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    )
      return res.writeHead(403).end();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const path =
      req.url === "/" ? "index.html" : req.url.slice(1).split("?")[0];
    if (path === "live.json") {
      const { last, failed, checked } = await current();
      res.setHeader("X-Checked", String(checked));
      if (failed || !last) return res.writeHead(503).end();
      res.setHeader("ETag", last.etag);
      if (req.headers["if-none-match"] === last.etag)
        return res.writeHead(304).end();
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(last.value));
    }
    const type = types[path.split(".").at(-1)];
    if (!type || !/^(?:screens\/)?[a-z-]+\.(?:html|css|js|svg|png)$/.test(path))
      return res.writeHead(404).end();
    try {
      let content;
      if (path === "content.js") {
        const { last } = await current();
        if (last)
          content =
            "window.JOURNAL = " +
            JSON.stringify(last.value).replaceAll("<", "\\u003c") +
            ";";
      }
      content ??= await readFile(new URL("../site/" + path, import.meta.url));
      if (path === "index.html")
        content = content.toString().replace("<body>", "<body data-live>");
      res.writeHead(200, { "Content-Type": type }).end(content);
    } catch {
      res.writeHead(404).end();
    }
  });
}
if (pathToFileURL(process.argv[1]).href === import.meta.url)
  preview().listen(4191, "127.0.0.1", () =>
    console.log("Journal at http://127.0.0.1:4191/"),
  );
