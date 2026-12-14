import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("opt-in screenshot is attached to the request and downloadable in the owner view", async (t) => {
  const { db, browser, signIn } = await journey(t);
  await db.query("UPDATE workspaces SET screenshot_mode='simulated'");
  const page = await browser.newPage({ viewport: { width: 375, height: 800 } });
  await signIn(page);
  await page.getByLabel("Subject").fill("Screenshot");
  await page.getByLabel("Message").fill("Please see screenshot");
  await page
    .getByLabel("Screenshot (optional)", { exact: false })
    .setInputFiles("site/screens/request.png");
  await page.getByText("Submit request").click();
  await page.getByText("View request").click();
  const download = page.waitForEvent("download", { timeout: 7000 });
  await page.getByText("Download screenshot").click();
  expect((await download).suggestedFilename()).toBe("screenshot.png");
  await expect(page.locator("main")).not.toContainText("base64");
});
