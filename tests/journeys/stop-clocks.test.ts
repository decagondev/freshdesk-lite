import { expect } from "@playwright/test";
import test from "node:test";
import { journey } from "./browser.ts";
import { warningDesk } from "../service/warnings.ts";
test("an administrator can stop deadlines and alerts together and still open tickets", async (t) => {
  const s = await journey(t);
  const { configure, id } = await warningDesk(s);
  await configure();
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "admin");
  await page.goto(s.base + "/?targets");
  await expect(page.getByLabel("Enable service targets")).toBeChecked();
  await expect(page.getByLabel("Enable deadline alerts")).toBeChecked();
  await page.getByLabel("End this measurement period").check();
  await page.getByRole("button", { name: "Stop clocks and alerts" }).click();
  await expect(page.locator("#target-feedback")).toContainText(
    "Clocks and alerts stopped.",
  );
  await page.reload();
  await expect(page.getByLabel("Enable service targets")).not.toBeChecked();
  await expect(page.getByLabel("Enable deadline alerts")).not.toBeChecked();
  await page.goto(s.base + "/?ticket=" + id);
  await expect(
    page.getByText("Timing", { exact: false }).first(),
  ).toBeVisible();
});
