import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { presetDesk } from "../service/presets.ts";
test("mobile preset preview leaves an unsent reply editable and preserves the existing draft", async (t) => {
  const s = await journey(t);
  const { ticket } = await presetDesk(s);
  const p = await s.browser.newPage({ viewport: { width: 380, height: 840 } });
  await s.signIn(p, "admin");
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  await p.goto(s.base + "/?connectors");
  await click("Enable presets");
  await expect(p.getByText("Disable presets")).toBeVisible();
  await p.goto(s.base + "/?ticket=" + ticket);
  await p.getByText("Action presets", { exact: true }).click();
  await p.getByLabel("Preset name").fill("Done");
  await p.getByLabel("Set status").selectOption("resolved");
  await p.getByLabel("Optional field").selectOption({ label: "Reviewed" });
  await p.locator("[data-choice] select").selectOption("true");
  await p.getByLabel("Append team reply").selectOption({ label: "Receipt" });
  await click("Save preset");
  const draft = p.locator("#replies textarea");
  await draft.fill("Hello");
  await click("Preview preset");
  await expect(p.locator("[data-plan]")).toContainText("Hi Maya, ticket 1.");
  await expect(draft).toHaveValue("Hello");
  await click("Apply preset");
  await expect(p.locator("#feedback")).toContainText("Nothing sent");
  await expect(draft).toHaveValue("Hello\n\nHi Maya, ticket 1.");
  await draft.fill("Edited");
  await expect(p.locator("article.message")).toHaveCount(1);
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});
