import test from "node:test";
import assert from "node:assert/strict";
import { journey } from "./browser.ts";
import { integration } from "../service/client.ts";
test("a portal submission reaches the local service feed and can be read through its references", async (t) => {
  const s = await journey(t);
  const client = await integration(s).issue(await s.login("admin"), ["read"]);
  const read = async (path: string) => {
    const result = await fetch(s.base + "/v1/service/north/" + path, {
      headers: { authorization: "Bearer " + client.credential },
    });
    assert.equal(result.status, 200);
    return result.json();
  };
  const start = await read("changes");
  const page = await s.browser.newPage();
  await s.signIn(page);
  await page.getByLabel("Subject").fill("Statement");
  await page.getByLabel("Message").fill("Missing statement");
  await page.getByText("Submit request").click();
  await page.getByText("View request").click();
  const next = await read("changes?after=" + start.after);
  const ticket = next.items.find((e: { kind: string }) => e.kind === "tickets");
  assert.equal(ticket.action, "refresh");
  const url = "tickets/" + ticket.id;
  assert.equal((await read(url)).subject, "Statement");
  const page1 = await read(url + "/conversations?limit=1");
  assert.equal(page1.items[0].body, "Missing statement");
  assert.deepEqual(
    (await read(url + "/conversations?after=" + page1.items[0].seq)).items,
    [],
  );
  assert.deepEqual((await read("changes?after=" + next.after)).items, []);
});
