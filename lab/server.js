import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { makeDesk } from "./desk.js";

// Loopback-only test fixture. Personas are selectable, not authenticated.
export function server() {
  const desk = makeDesk();
  const assets = new Map([
    ["/", ["index.html", "text/html"]],
    ["/ui.js", ["ui.js", "text/javascript"]],
    ["/style.css", ["style.css", "text/css"]],
  ]);
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'",
    );
    try {
      const host = "127.0.0.1:" + req.socket.localPort;
      if (
        req.headers.host !== host ||
        (req.headers.origin && req.headers.origin !== "http://" + host)
      )
        return res.writeHead(403).end();
      if (req.method === "GET" && assets.has(req.url)) {
        const [file, type] = assets.get(req.url);
        const data = await readFile(new URL(file, import.meta.url));
        return res
          .writeHead(200, { "Content-Type": type + "; charset=utf-8" })
          .end(data);
      }
      if (
        req.method !== "POST" ||
        req.url !== "/desk" ||
        req.headers["content-type"] !== "application/json"
      )
        return res.writeHead(404).end();
      let data = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        data += chunk;
        if (data.length > 32000) return res.writeHead(413).end();
      }
      const command = JSON.parse(data);
      const result = desk(command.actor, command);
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(result));
    } catch (err) {
      res
        .writeHead(400, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: err.message }));
    }
  });
}
if (pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 4173);
  server().listen(port, "127.0.0.1", () =>
    console.log("Demo at http://127.0.0.1:" + port),
  );
}
