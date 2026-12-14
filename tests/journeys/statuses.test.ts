import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";

test("A retired status remains in case history and can return to the default state", async (t) => {
  const { signIn, browser, call, login } = await journey(t);
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Service booking", body: "Could you help?" },
    { "idempotency-key": "one" },
  );
  const p = await browser.newPage();
  await signIn(p, "admin");
  const workflow = p.getByRole("link", { name: "Workflows" });
  await workflow.click();
  await p.getByText("New status", { exact: true }).click();
  await p.getByLabel("Status label").fill("Awaiting parts");
  await p.getByText("Publish status").click();
  await expect(p.getByText("Awaiting parts · pending · v1")).toBeVisible();
  const open = async () => {
    await p.getByRole("link", { name: "Inbox", exact: true }).click();
    await p.getByRole("link", { name: /Service booking/ }).click();
  };
  await open();
  const status = p.getByRole("combobox", { name: "Status", exact: true });
  await status.selectOption({ label: "Awaiting parts · pending" });
  await p.getByText("Save changes").click();
  await expect(p.getByText("Property history (1)")).toBeVisible();
  await workflow.click();
  await p.getByText("Awaiting parts · pending · v1").click();
  const form = p.locator("details[open] form");
  await form.getByLabel("Availability").selectOption("no");
  await form.getByText("Publish status").click();
  await expect(
    p.getByText("Awaiting parts · pending · v2 · Retired"),
  ).toBeVisible();
  await open();
  await expect(status.locator("option:checked")).toContainText("retired");
  await status.selectOption("pending");
  await p.getByText("Save changes").click();
  await p.getByText("Property history (2)").click();
  await expect(
    p.getByText(/status from Awaiting parts to pending/),
  ).toBeVisible();
  await expect(status.locator("option:checked")).toHaveText("Pending");
});
