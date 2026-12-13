import test from "node:test";
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";

test("only the owner sees public history, can reopen and link a follow-up", async (t) => {
  const { browser, signIn, login, call, base } = await journey(t);
  const page = await browser.newPage();
  const other = await browser.newPage();
  const admin = await login("admin");
  const email = "sam@north.example";
  await call("POST", "/v1/admin/members", admin, {
    email,
    name: "Sam",
    role: "requester",
  });
  await signIn(page);
  await signIn(other, "requester", "north", email);
  await page.getByLabel("Subject").fill("Query <em>one</em>");
  await page.getByLabel("Message").fill("What happens next?");
  await page.getByText("Submit request", { exact: false }).click();
  await page.getByText("View request").click();
  await expect(page.getByRole("heading")).toHaveText("Query <em>one</em>");
  const first = page.url();
  const id = new URL(first).searchParams.get("requests");
  const agent = "/v1/agent/tickets/" + id;
  async function change(path: string, body: Record<string, string>, v: number) {
    const res = await call(path ? "POST" : "PATCH", agent + path, admin, body, {
      "if-match": '"' + v + '"',
      "idempotency-key": "event" + v,
    });
    assert.ok(res.statusCode < 300, res.body);
  }
  const list = async () =>
    (await page.request.get(base + "/v1/me/tickets")).text();
  const before = await list();
  await change("/notes", { body: "PRIVATE_MARKER" }, 1);
  assert.equal(await list(), before);
  await change("/replies", { body: "Check the dates" }, 2);
  await change("", { status: "resolved" }, 3);
  await other.getByText("My requests").click();
  await expect(other.locator("main")).toContainText("No requests");
  await other.goto(first);
  await expect(other.getByRole("alert")).toContainText("Not found");
  await page.reload();
  await expect(page.locator(".state")).toHaveText("resolved");
  await expect(page.locator("article p")).toHaveText([
    "What happens next?",
    "Check the dates",
  ]);
  await page.getByLabel("Your reply").fill("Still waiting");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.locator(".state")).toHaveText("open");
  await expect(page.locator("article").last()).toContainText("Still waiting");
  await expect(page.locator(".event")).toHaveText([
    /^Status changed to resolved/,
    /^Status changed to open/,
  ]);
  await change("", { status: "resolved" }, 5);
  await change("", { status: "closed" }, 6);
  await page.reload();
  await page.getByLabel("Follow-up message").fill("A new question");
  await page.getByRole("button", { name: "Open follow-up" }).click();
  await expect(page.locator("article p")).toHaveText(["A new question"]);
  await page.getByText("your previous request").click();
  await expect(page).toHaveURL(first);
  await expect(page.locator(".state")).toHaveText("closed");
  await page.getByRole("navigation").getByText("My requests").click();
  await expect(page.locator(".request .hint")).toHaveText([/^#2 /, /^#1 /]);
  assert.doesNotMatch(
    await list(),
    /PRIVATE_MARKER|version|assignee|workspace_id|priority|updated_at/,
  );
});
