import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { configure } from "../service/form-fixture.ts";
test("Phone and keyboard intake keep public answers across type changes and a revision", async (t) => {
  const s = await journey(t);
  const { amount, publish, config, type_id } = await configure(s);
  const other = await publish("forms", {
    action: "create",
    version: config.version,
    form: {
      name: "Billing",
      position: 2,
      instructions: "Add a reference",
      layout: "message-first",
    },
  });
  const page = await s.browser.newPage({
    viewport: { width: 360, height: 720 },
  });
  await s.signIn(page);
  await page.getByLabel("Subject").fill("Boxes");
  await page.getByLabel("Message").fill("How many?");
  await page.getByLabel("Quantity").fill("0");
  await expect(page.getByText("Reviewed")).toHaveCount(0);
  const type = page.getByLabel("Request type");
  await type.selectOption({ label: "Billing" });
  await expect(page.getByLabel("Quantity")).toHaveCount(0);
  await expect(page.locator("#intake label").first()).toContainText("Message");
  await type.selectOption({ label: "Product" });
  await expect(page.getByLabel("Quantity")).toHaveValue("0");
  const { id, type_id: _, ...definition } = amount;
  await publish("fields", {
    id,
    type_id,
    version: other.version,
    field: { ...definition, label: "Units" },
  });
  await page.getByLabel("Quantity").press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("form changed");
  await expect(page.getByLabel("Units")).toHaveValue("0");
  await expect(page.getByLabel("Message")).toHaveValue("How many?");
  await expect(page.getByLabel("Subject")).toHaveValue("Boxes");
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.getByLabel("Units").press("Tab");
  await page.keyboard.press("Enter");
  await page.getByText("View request").click();
  await expect(page.locator("dt")).toHaveText("Units");
  await expect(page.locator("dd")).toHaveText("0");
  await expect(page.getByText("How many?")).toBeVisible();
});
