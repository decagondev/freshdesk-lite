import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { trackerDesk } from "../service/tracker.ts";
import { dispatchTracker } from "../../app/connectors/tracker.ts";
test("local tracker requires a fresh review after editing the summary", async (t) => {
  const s = await journey(t);
  const { first } = await trackerDesk(s);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Connectors" }).click();
  await page.getByText("Enable Jira").click();
  await expect(page.getByText("Disable Jira")).toBeVisible();
  await page.goto(s.base + "/?ticket=" + first.id);
  await page.getByText("Jira hand-off").click();
  const summary = page.getByLabel("Tracker summary");
  await summary.fill("Rendering issue");
  await page.getByText("Review hand-off").click();
  await expect(page.getByText("Confirm hand-off")).toBeVisible();
  await summary.fill("Mobile rendering issue");
  await expect(page.getByText("Confirm hand-off")).toBeHidden();
  await page.getByText("Review hand-off").click();
  await page.getByText("Confirm hand-off").click();
  await expect(page.getByText("Tracker status · queued")).toBeVisible();
  await dispatchTracker(s.db);
  await page.reload();
  await expect(page.getByText("Tracker status · linked")).toBeVisible();
  await expect(page.getByText("Mobile rendering issue")).toBeVisible();
});
