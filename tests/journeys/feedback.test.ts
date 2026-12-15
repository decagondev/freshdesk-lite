import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { surveyDesk } from "../service/surveys.ts";
test("supervisor filters private comments by team and sees older resolutions marked excluded", async (t) => {
  const s = await journey(t);
  const { settings, change, invite, rate } = await surveyDesk(s);
  await settings();
  await change("resolved", 1);
  await rate((await invite()).id, 5, "<strong>Clear explanation</strong>");
  await change("open", 2);
  await change("resolved", 3);
  await rate((await invite()).id, 3, "Follow-up needed");
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Feedback" }).click();
  await page.getByLabel("Current team").selectOption("none");
  await expect(page.locator("#feedback-history")).toBeFocused();
  await expect(
    page.getByText("0 of 1 valid ratings scored 4 or 5."),
  ).toBeVisible();
  await expect(page.getByText("Reopened · excluded")).toBeVisible();
  await expect(
    page.getByText("<strong>Clear explanation</strong>"),
  ).toBeVisible();
  await page.locator("article a").first().click();
  await expect(
    page.getByText("Portal survey", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText("Follow-up needed")).toHaveCount(0);
});
