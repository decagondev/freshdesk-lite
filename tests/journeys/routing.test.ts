import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("admin reorders, disables and publishes rules after a dry run", async (t) => {
  const { browser, signIn } = await journey(t);
  const p = await browser.newPage();
  await signIn(p, "admin");
  await p.getByRole("link", { name: "Routing rules" }).click();
  await p.locator("[name=mode]").selectOption("on");
  const row = p.locator(".rule");
  for (const priority of ["low", "urgent"]) {
    await p.getByText("Add rule").click();
    await row
      .last()
      .getByLabel("Rule name")
      .fill(priority + " <invoice>");
    await row.last().getByLabel("Subject contains").fill("invoice");
    await row.last().getByLabel("Set priority").selectOption(priority);
  }
  const preview = p.getByText("Preview result"),
    result = p.locator("#result");
  await p.getByLabel("Sample subject").fill("Missing Invoice");
  await preview.click();
  await expect(result).toContainText("Rule 1 · low <invoice>");
  await row.last().getByText("Move up").click();
  await expect(result).toBeEmpty();
  await preview.click();
  await expect(result).toContainText("set urgent priority");
  await row.first().getByLabel("State").selectOption("disabled");
  await preview.click();
  await expect(result).toContainText("Rule 2 · low");
  await p.getByText("Publish rules").click();
  await expect(result).toHaveText("Published version 1.");
  await p.reload();
  await expect(row.first().getByLabel("State")).toHaveValue("disabled");
  await expect(row.last().getByLabel("Rule name")).toHaveValue("low <invoice>");
  await row.last().getByText("Remove").click();
  await expect(p.getByLabel("Sample subject")).toHaveValue("");
  await p.getByLabel("Sample subject").fill("Invoice");
  await preview.click();
  await expect(result).toContainText("No matching rule");
});
