import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { corpus, publish } from "./articles.ts";
test("labelled public search is scoped and ranks titles and body matches", async (t) => {
  const s = await staged(t);
  const north = await s.login("admin");
  const south = await s.login("admin", "south");
  await publish(s, south, "Invoice PDF", "South only");
  const search = async (q: string, w = "north") =>
    (
      await s.call(
        "GET",
        "/v1/articles?workspace=" + w + "&q=" + encodeURIComponent(q),
      )
    ).json();
  for (const [title, body] of corpus)
    if (title) await publish(s, north, title, body);
  let hits = 0,
    total = 0,
    empty = 0;
  for (const [title, , ...queries] of corpus)
    for (const q of queries) {
      const rows = await search(q);
      if (!title) {
        assert.deepEqual(rows, []);
        empty++;
        continue;
      }
      assert.ok(
        !rows.some((a: { excerpt: string }) => a.excerpt === "South only"),
      );
      if (rows.slice(0, 3).some((a: { title: string }) => a.title === title))
        hits++;
      total++;
    }
  assert.equal((await search("invoice PDF", "south"))[0].excerpt, "South only");
  assert.equal(
    (await search("Download an invoice"))[0].title,
    "Download an invoice",
  );
  t.diagnostic("Top three " + hits + "/" + total + ", no-result " + empty);
  assert.ok(total >= 30 && hits / total >= 0.9);
  assert.equal(empty, 3);
});
