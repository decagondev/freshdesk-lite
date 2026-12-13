import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const types = {
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  svg: "image/svg+xml",
  png: "image/png",
};
createServer(async (req, res) => {
  const path = req.url === "/" ? "index.html" : req.url.slice(1).split("?")[0];
  const type = types[path.split(".").at(-1)];
  if (!type || !/^(?:screens\/)?[a-z-]+\.(?:html|css|js|svg|png)$/.test(path))
    return res.writeHead(404).end();
  try {
    const data = await readFile(new URL("../site/" + path, import.meta.url));
    res
      .writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" })
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
}).listen(4191, "127.0.0.1", () =>
  console.log("Journal at http://127.0.0.1:4191/"),
);
