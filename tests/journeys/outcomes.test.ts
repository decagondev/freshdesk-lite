import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { outcomeDesk } from "../service/outcome-fixture.ts";
test("service report explains sample sizes and unavailable working measures", async (t) => {
  const s = await journey(t);
  const { filters, stop } = await outcomeDesk(s);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 820 },
  });
  await s.signIn(page, "admin");
  await page.goto(s.base + "/?reports&" + filters);
  const view = page.locator("#outcomes");
  await expect(view).toContainText("80 min across 3 answered · 1 unanswered");
  await expect(view).toContainText("360 min across 2 resolved · 1 reopened");
  await expect(view).toContainText(
    "1 of 1 satisfied · Awaiting or missing feedback 1",
  );
  await expect(view).toContainText("2 of 3 met · 240 min average");
  await stop();
  await page.reload();
  await expect(view).toContainText("Unavailable · calendar or targets off.");
  await expect(view).not.toContainText("240 min");
});
