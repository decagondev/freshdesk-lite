import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("a calendar preview shows the real spring gap and a holiday before an administrator opts in", async (t) => {
  const s = await journey(t);
  const p = await s.browser.newPage({ viewport: { width: 380, height: 810 } });
  await s.signIn(p, "admin");
  await p.getByRole("link", { name: "Workflows" }).click();
  await p.getByRole("link", { name: "Business calendar" }).click();
  const summary = p.locator("#calendar-feedback");
  await expect(summary).toContainText("Off · Revision 0");
  await p.getByText("Add shift").click();
  const last = p.locator("#shifts .row").last();
  await last.getByLabel("Day").selectOption("7");
  await last.getByLabel("Start").fill("00:00");
  await last.getByLabel("End").fill("04:00");
  await p.getByText("Add holiday").click();
  await p.getByLabel("Closed date").fill("2026-03-30");
  await p.getByLabel("Week starting").fill("2026-03-29");
  await p.getByText("Preview week").click();
  const preview = p.locator("#calendar-preview");
  await expect(preview).toContainText("2026-03-29 · 180 min");
  await expect(preview).toContainText("2026-03-30 · Holiday");
  await p.getByLabel("Enable business calendar").check();
  await expect(preview).toBeEmpty();
  await p.getByText("Preview week").click();
  await p.getByText("Publish calendar").click();
  await expect(summary).toContainText("Enabled · Revision 1");
  await p.reload();
  await expect(p.getByLabel("Closed date")).toHaveValue("2026-03-30");
  await p.getByLabel("Enable business calendar").uncheck();
  await p.getByText("Preview week").click();
  await p.getByText("Publish calendar").click();
  await expect(summary).toContainText("Off · Revision 2");
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(380);
});
