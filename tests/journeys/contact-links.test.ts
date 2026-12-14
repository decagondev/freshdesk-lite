import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { emailTicket } from "../service/email.ts";
test("administrator sees ambiguity, confirms a verified requester and can undo the association", async (t) => {
  const { browser, signIn, db, login, call } = await journey(t);
  const email = "requester@north.example";
  await login();
  await emailTicket(db, email);
  await call(
    "POST",
    "/v1/agent/contacts",
    await login("agent"),
    { action: "create", name: "Shared mailbox", email },
    { "idempotency-key": "manual" },
  );
  const p = await browser.newPage();
  await signIn(p, "admin");
  await p.getByRole("link", { name: /Invoice/ }).click();
  await p.getByRole("link", { name: email }).click();
  await expect(p.getByText(/Shared address\./)).toBeVisible();
  const confirmation = p.getByRole("checkbox");
  const button = p.getByRole("button", { name: "Link requester", exact: true });
  await button.click();
  await expect(p.getByText("No linked sign-in")).toBeVisible();
  await p
    .getByRole("combobox", { name: "Verified requester" })
    .selectOption({ index: 1 });
  await confirmation.check();
  await button.click();
  await expect(p.getByText("Requester linked")).toBeVisible();
  await confirmation.check();
  await p.getByText("Unlink requester").click();
  await expect(p.getByText("No linked sign-in")).toBeVisible();
  await expect(p.getByText(/Robin · unlinked/)).toBeVisible();
});
