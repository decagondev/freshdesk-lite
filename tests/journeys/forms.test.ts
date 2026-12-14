import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";

test("Publish a message-first default without changing another workspace", async (t) => {
  const { browser, signIn } = await journey(t);
  const admin = await browser.newPage(),
    customer = await browser.newPage(),
    other = await browser.newPage();
  await signIn(admin, "admin");
  await admin.getByRole("link", { name: "Workflows" }).click();
  await admin.getByText("New request type").click();
  const editor = admin.locator("#type-new");
  await editor.getByLabel("Type name").fill("Product help");
  await editor
    .getByLabel("Intake instructions")
    .fill("Include the product code.");
  await editor.getByLabel("Form layout").selectOption("message-first");
  await editor.getByText("Publish type").click();
  await admin
    .getByLabel("Default form")
    .selectOption({ label: "Product help" });
  await Promise.all([
    admin.waitForEvent("load"),
    admin.getByText("Set default").click(),
  ]);
  await signIn(customer);
  await expect(
    customer.getByRole("heading", { name: "Product help" }),
  ).toBeVisible();
  await expect(customer.getByText("Include the product code.")).toBeVisible();
  await expect(customer.locator("#intake label").first()).toContainText(
    "Message",
  );
  await signIn(other, "requester", "south");
  await expect(other.locator("#intake label").first()).toContainText("Subject");
  await customer.getByLabel("Subject").fill("Intake test");
  await customer.getByLabel("Message").fill("Widget 47");
  await customer.getByText("Submit request").click();
  await expect(customer.getByText("Request received")).toBeVisible();
  await admin.getByRole("link", { name: "Inbox", exact: true }).click();
  await admin.getByRole("link", { name: /Intake test/ }).click();
  await expect(admin.getByText("Type · Product help")).toBeVisible();
});
