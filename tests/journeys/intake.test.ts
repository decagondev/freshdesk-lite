import test from "node:test";
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";

test("verified intake via keyboard preserves input and retries a lost response", async (t) => {
  const { browser, signIn, db } = await journey(t);
  const page = await browser.newPage({ viewport: { width: 375, height: 770 } });
  await signIn(page);
  const subject = page.getByLabel("Subject", { exact: true });
  const body = page.getByLabel("Message", { exact: true });
  await subject.fill(" ");
  await body.fill("Question for the team");
  await body.press("Tab");
  await page.keyboard.press("Enter");
  await expect(subject).toBeFocused();
  await expect(page.getByRole("alert")).toContainText("subject");
  await expect(body).toHaveValue("Question for the team");
  await subject.fill("Account question");
  await page.route(
    "**/v1/me/tickets",
    async (route) => {
      const res = await route.fetch();
      assert.equal(res.status(), 201);
      await route.abort();
    },
    { times: 1 },
  );
  await subject.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Retry");
  await expect(subject).toHaveValue("Account question");
  await subject.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Request received" }),
  ).toBeFocused();
  await expect(page.locator("main")).toContainText("#1");
  assert.equal((await db.query("SELECT * FROM tickets")).rowCount, 1);
  assert.equal((await db.query("SELECT * FROM messages")).rowCount, 1);
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.getByText("Sign out").click();
  await expect(page.getByLabel("Email address")).toBeVisible();
});
