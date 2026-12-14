import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("admin sees a credential once, dismisses it and manages the client without revealing it again", async (t) => {
  const s = await journey(t);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 800 },
  });
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Connectors" }).click();
  await page.getByText("Service identities").click();
  await page.getByText("Issue a client").click();
  await page.getByLabel("Client label").fill("Reporting");
  await page.getByLabel("Ticket access").selectOption("all");
  await page.getByLabel("Read records").check();
  await page.getByText("Issue credential").click();
  const once = page.getByLabel("New credential");
  await expect(once).toBeVisible();
  expect(Boolean(await once.inputValue())).toBe(true);
  await page.getByText("Dismiss credential").click();
  expect(Boolean(await once.inputValue())).toBe(false);
  await page.reload();
  await expect(page.getByText("Reporting · active")).toBeVisible();
  await expect(once).toBeHidden();
  await page.getByText("Manage credential").click();
  await page.getByText("Rotate credential").click();
  await expect(once).toBeVisible();
  await page.getByText("Manage credential").click();
  await page.getByText("Revoke client").click();
  await expect(page.getByText("Reporting · revoked")).toBeVisible();
  await expect(once).toBeHidden();
});
