import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { configure } from "../service/form-fixture.ts";

test("Configure and correct a missing resolution answer without losing edits", async (t) => {
  const s = await journey(t);
  const { browser, login, call, signIn } = s;
  await configure(s);
  const p = await browser.newPage();
  await signIn(p, "admin");
  await p.getByRole("link", { name: "Workflows" }).click();
  await p.getByText("Fields for Product").click();
  await p.getByText("2 · Reviewed · staff").click();
  await p.getByRole("checkbox", { name: "Resolved" }).check();
  await Promise.all([
    p.waitForEvent("load"),
    p.getByRole("button", { name: "Publish field" }).click(),
  ]);
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Parts check", body: "Help" },
    { "idempotency-key": "one" },
  );
  await p.getByRole("link", { name: "Inbox", exact: true }).click();
  await p.getByRole("link", { name: /Parts check/ }).click();
  await p.getByLabel("Quantity").fill("0");
  await p
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("resolved");
  await p.getByText("Save changes").click();
  const field = p.getByRole("combobox", { name: /Reviewed/ });
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription("Required for resolved.");
  await expect(p.getByLabel("Quantity")).toHaveValue("0");
  await field.selectOption("false");
  await p.getByText("Save changes").click();
  await expect(p.locator("#feedback")).toHaveText("Changes saved.");
  await expect(field).toHaveValue("false");
  await expect(p.getByText("Property history (1)")).toBeVisible();
});
