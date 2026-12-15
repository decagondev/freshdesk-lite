import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { workload } from "../service/workload.ts";
test("supervisors can share a bounded report with a lead without passing along permissions", async (t) => {
  const s = await journey(t);
  const { lead, team } = await workload(s);
  await lead();
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 820 },
  });
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Reports" }).click();
  await page.getByRole("button", { name: "Enable reporting" }).click();
  await page.getByLabel("From", { exact: true }).fill("2026-03-08");
  await page.getByLabel("Through").fill("2026-03-09");
  await page.getByLabel("Time zone").fill("America/New_York");
  await page.getByText("Apply period").click();
  await expect(page.locator("#workload")).toHaveText(
    "4 new · 3 active · 2 unassigned",
  );
  await page.getByRole("link", { name: "Devices / Desktop" }).click();
  await expect(page.locator("#workload")).toHaveText(
    "2 new · 1 active · 1 unassigned",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(380);
  const shared = page.url();
  const agent = await s.browser.newPage();
  await s.signIn(agent, "agent");
  await agent.goto(shared);
  await expect(agent.locator("#workload")).toHaveText(
    "2 new · 1 active · 1 unassigned",
  );
  await s.db.query("UPDATE group_members SET lead=false WHERE group_id=$1", [
    team,
  ]);
  await agent.reload();
  await expect(agent.locator("#workload")).toHaveText(
    "0 new · 0 active · 0 unassigned",
  );
  await expect(agent.getByText("Devices / Desktop")).toHaveCount(0);
});
