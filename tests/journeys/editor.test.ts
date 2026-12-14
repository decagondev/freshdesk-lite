import test from "node:test";
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";

test("draft v2 stays private until approval and withdrawal removes search and detail immediately", async (t) => {
  const { browser, base, signIn, call, login, db } = await journey(t);
  const agent = await browser.newPage(),
    admin = await browser.newPage(),
    reader = await browser.newPage();
  await signIn(agent, "agent");
  await signIn(admin, "admin");
  await agent.getByRole("link", { name: "Articles" }).click();
  for (const [label, value] of [
    ["Category", "Billing"],
    ["Folder", "Payments"],
    ["Title", "Invoice guide"],
    ["Article text", "First version"],
  ])
    await agent.getByLabel(label, { exact: true }).fill(value);
  await agent.getByText("Save draft").click();
  await expect(
    agent.getByRole("heading", { name: "Revision 1" }),
  ).toBeVisible();
  const id = new URL(agent.url()).searchParams.get("editor");
  const list = base + "/v1/articles?workspace=north&q=invoice";
  const detail = base + "/v1/articles/" + id + "?workspace=north";
  const get = async (url: string) => (await reader.request.get(url)).json();
  assert.deepEqual(await get(list), []);
  assert.equal(
    (
      await call(
        "POST",
        "/v1/admin/articles",
        await login("agent"),
        { id, version: 1, action: "publish" },
        { "idempotency-key": "first" },
      )
    ).statusCode,
    403,
  );
  await admin.goto(agent.url());
  await admin.getByText("Publish revision").click();
  await expect(admin.getByText(/Customers see version 1/)).toBeVisible();
  assert.equal((await get(detail)).body, "First version");
  await agent.reload();
  await agent.getByLabel("Article text").fill("Second version");
  await agent.getByText("Save draft").click();
  await expect(
    agent.getByRole("heading", { name: "Revision 2" }),
  ).toBeVisible();
  assert.equal((await get(detail)).body, "First version");
  assert.equal((await get(list))[0].excerpt, "First version");
  await admin.getByText("Withdraw article").click();
  await expect(admin.getByRole("alert")).toContainText("Article changed");
  await admin.reload();
  await admin.getByText("Publish revision").click();
  await expect(admin.getByText(/Customers see version 2/)).toBeVisible();
  assert.equal((await get(detail)).body, "Second version");
  assert.equal(
    (await reader.request.get(detail.replace("north", "south"))).status(),
    404,
  );
  await admin.getByText("Withdraw article").click();
  await expect(admin.getByText(/not published/)).toBeVisible();
  assert.equal((await reader.request.get(detail)).status(), 404);
  assert.deepEqual(await get(list), []);
  assert.equal((await db.query("SELECT * FROM article_revisions")).rowCount, 2);
});
