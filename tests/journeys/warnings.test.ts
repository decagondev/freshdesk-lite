import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { warningDesk } from "../service/warnings.ts";
test("group lead enables warnings and opens the ticket from My alerts on mobile", async (t) => {
  const s = await journey(t);
  const { plan, work, id } = await warningDesk(s);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "admin");
  await page.goto(s.base + "/?targets");
  await page.getByLabel("Enable deadline alerts").check();
  await page.getByLabel("Minutes before deadline").fill("10");
  await page.getByText("Save deadline alerts").click();
  await expect(page.locator("#alert-feedback")).toHaveText(
    "Deadline alerts enabled.",
  );
  await plan();
  await work();
  await page.goto(s.base + "/?alerts");
  await expect(page.getByText(/Warning/)).toBeVisible();
  await page.getByRole("link", { name: /First reply/ }).click();
  await expect(page).toHaveURL(s.base + "/?ticket=" + id);
  await expect(
    page.getByText("Timing", { exact: false }).first(),
  ).toBeVisible();
});
