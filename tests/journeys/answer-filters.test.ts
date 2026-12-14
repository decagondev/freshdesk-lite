import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { configure } from "../service/form-fixture.ts";
import { product } from "../service/tree-fixture.ts";

test("A saved answer filter narrows the inbox and stays empty after approval is withdrawn", async (t) => {
  const s = await journey(t);
  const { config, type_id, amount, publish } = await configure(
    s,
    "north",
    "Devices",
    { ...product, filterable: true },
  );
  const customer = await s.login();
  for (const key of ["desk", "mobile"])
    await s.call(
      "POST",
      "/v1/me/tickets",
      customer,
      {
        subject: "Help " + key,
        body: "Question",
        type_id,
        form_version: config.version,
        answers: { [amount.id]: key },
      },
      { "idempotency-key": key },
    );
  const page = await s.browser.newPage();
  await s.signIn(page, "agent");
  await page.getByLabel("Answer field").selectOption(amount.id);
  await page.getByLabel("Answer value").selectOption("desk");
  await page.getByText("Personal views (0)").click();
  await page.getByLabel("View name").fill("Office");
  await page.getByText("Save current filters").click();
  await expect(page.getByRole("heading", { name: "Office" })).toBeVisible();
  await expect(page.locator(".ticket")).toHaveCount(1);
  await expect(page.locator(".ticket")).toContainText("Help desk");
  await publish("fields", {
    version: config.version,
    type_id,
    id: amount.id,
    field: product,
  });
  await page.reload();
  await expect(
    page.getByText(/Answer filter unavailable.*No results/),
  ).toBeVisible();
  await expect(page.locator(".ticket")).toHaveCount(0);
  await expect(
    page.getByLabel("Answer field").locator("option:checked"),
  ).toHaveText("Retired or unavailable");
});
