import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("staff manage a company, associate a contact and explicitly detach a single case", async (t) => {
  const { browser, signIn, login, call } = await journey(t);
  const p = await browser.newPage();
  await signIn(p, "agent");
  const contacts = p.getByRole("link", { name: "Contacts", exact: true });
  await contacts.click();
  await p.getByText("Manage companies").click();
  await p.getByLabel("Company name").fill("Blue & Green");
  await p.getByText("Add company").click();
  await p.getByText("Blue & Green").click();
  await p.getByLabel("New name").fill("Blue Green");
  await p.getByText("Rename company").click();
  await expect(p.locator("summary")).toHaveText("Blue Green");
  await contacts.click();
  await p.getByText("Maya", { exact: true }).click();
  const select = p.getByRole("combobox", { name: "Contact company" });
  await select.selectOption({ label: "Blue Green" });
  await Promise.all([
    p.waitForEvent("load"),
    p.getByText("Save company").click(),
  ]);
  await expect(select.locator("option:checked")).toHaveText("Blue Green");
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Company check", body: "Follow up" },
    { "idempotency-key": "org" },
  );
  await p.getByRole("link", { name: "Inbox", exact: true }).click();
  await p.getByRole("link", { name: /Company check/ }).click();
  const ticket = p.getByRole("combobox", { name: "Ticket company" });
  await expect(ticket.locator("option:checked")).toHaveText("Blue Green");
  await ticket.selectOption("");
  await p.getByText("Save changes").click();
  await p.getByText("Property history (1)").click();
  await expect(p.getByText(/company from Blue Green to none/)).toBeVisible();
});
