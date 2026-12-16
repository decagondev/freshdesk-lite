import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { skillDesk } from "../service/capabilities.ts";
test("admin tests a product and module against a group skill before portal assignment", async (t) => {
  const s = await journey(t);
  const { create } = await skillDesk(s);
  const p = await s.browser.newPage({ viewport: { width: 380, height: 850 } });
  await s.signIn(p, "admin");
  await p.goto(s.base + "/?rules");
  await p.getByLabel("Skill codes").fill("layout");
  await Promise.all([
    p.waitForEvent("load"),
    p.getByText("Save skills").click(),
  ]);
  await expect(p.getByLabel("Skill codes")).toHaveValue("layout");
  await p.locator("[name=mode]").selectOption("on");
  await p.getByText("Add rule").click();
  await p.getByLabel("Rule name").fill("Expert");
  const label = "Support · Product · Desktop · Module · Editor";
  await p.locator("[name=match]").selectOption({ label });
  await p
    .getByLabel("Specialist group and skill")
    .selectOption({ label: "Editors · layout" });
  await p.getByLabel("Sample product and module").selectOption({ label });
  await p.getByLabel("Sample subject").fill("Page");
  await p.getByText("Preview result").click();
  await expect(p.locator("#result")).toContainText(
    "route to Editors for layout and assign to Alex",
  );
  await p.getByText("Publish rules").click();
  await expect(p.locator("#result")).toContainText("Published version 1");
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  const { id } = (await create()).json();
  await p.goto(s.base + "/?ticket=" + id);
  await expect(p.locator("#initial-route")).toContainText(
    "Module · Editor · Editors · layout",
  );
  await expect(p.locator("#initial-route")).toContainText("Alex");
});
