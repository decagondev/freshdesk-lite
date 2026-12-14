import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { files } from "../service/documents.ts";
import { weekdays } from "../service/targets.ts";
test("an administrator can compare a priority override to the default before publishing", async (t) => {
  const s = await journey(t);
  await files(s).post("/v1/admin/calendar", await s.login("admin"), {
    revision: 0,
    enabled: true,
    definition: weekdays,
  });
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Workflows" }).click();
  await page.getByRole("link", { name: "Service targets" }).click();
  await page.getByLabel("Enable service targets").check();
  await page.getByText("Add override").click();
  await page.locator("#overrides").getByLabel("First reply (min)").fill("20");
  await page.getByText("Preview selection").click();
  await expect(page.locator("#selection")).toContainText("Workspace default");
  await page.getByLabel("Sample priority").selectOption("urgent");
  await page.getByText("Preview selection").click();
  await expect(page.locator("#selection")).toContainText(
    "First reply · 20 min",
  );
  await page.getByText("Publish targets").click();
  await expect(page.locator("#target-feedback")).toContainText(
    "Enabled · Revision 1",
  );
  await page.reload();
  await expect(
    page.locator("#overrides").getByLabel("First reply (min)"),
  ).toHaveValue("20");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(380);
});
