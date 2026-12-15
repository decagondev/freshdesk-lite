import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { staffDesk } from "../service/internal.ts";
test("administrator reviews a saved audience and withdraws the staff copy on mobile", async (t) => {
  const s = await journey(t);
  const { first, read } = await staffDesk(s);
  const p = await s.browser.newPage({ viewport: { width: 380, height: 820 } });
  await s.signIn(p, "admin");
  await p.getByRole("link", { name: "Staff guides" }).click();
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  await click("Enable staff guides");
  await p.getByLabel("Audience").selectOption(first.id);
  await p.getByLabel("Guide title").fill("Escalations");
  await p.getByLabel("Instructions").fill("Check the team handbook.");
  await click("Save staff draft");
  await click("Approve for Billing");
  await expect(p.getByText("Approved · Billing · v1")).toBeVisible();
  expect((await read()).articles).toHaveLength(1);
  await click("Withdraw guide");
  await expect(
    p.getByRole("button", { name: "Approve for Billing" }),
  ).toBeVisible();
  expect((await read()).articles).toHaveLength(0);
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});
