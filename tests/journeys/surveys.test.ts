import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { surveyDesk } from "../service/surveys.ts";
test("administrator opts in and a signed-in requester can privately rate a resolution once", async (t) => {
  const s = await journey(t);
  const { id, change } = await surveyDesk(s);
  const admin = await s.browser.newPage();
  await s.signIn(admin, "admin");
  await admin.getByRole("link", { name: "Workflows" }).click();
  await admin.getByText("Resolution surveys", { exact: true }).click();
  await admin.getByLabel("Offer resolution surveys").check();
  await admin.getByLabel("Days to respond").fill("3");
  await admin.getByText("Save survey settings").click();
  await expect(admin.locator("#survey-result")).toHaveText("Surveys enabled.");
  await change("resolved", 1);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page);
  await page.getByRole("link", { name: "My requests" }).click();
  await page.getByText("Portal survey").click();
  await expect(page).toHaveURL(s.base + "/?requests=" + id);
  await page.getByLabel("Support rating").selectOption("5");
  await page.getByLabel("Comment (optional)").fill("Thank you");
  await page.getByRole("button", { name: "Submit rating" }).click();
  await expect(page.getByText("Thank you for your feedback.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Your reply")).toBeVisible();
  await expect(page.getByLabel("Support rating")).toHaveCount(0);
});
