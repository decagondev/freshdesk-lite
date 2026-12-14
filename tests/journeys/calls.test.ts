import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("staff log an unlinked phone enquiry, see the private summary and complete a callback", async (t) => {
  const { browser, signIn } = await journey(t);
  const p = await browser.newPage();
  await signIn(p, "agent");
  const calls = p.getByRole("link", { name: "Calls", exact: true });
  await calls.click();
  await p.getByLabel("Outcome").selectOption("voicemail");
  await p.getByLabel("Phone (optional)").fill("202 555 0102");
  await p
    .getByLabel("Callback (optional", { exact: false })
    .fill("2030-12-20T14:00");
  await p.getByLabel("Private summary").fill("Call after lunch");
  await p.getByLabel("Ticket number (optional)").fill("99");
  await p.getByText("Log call", { exact: true }).click();
  await expect(p.getByRole("alert")).toContainText("verified ticket");
  await p.getByLabel("Ticket number (optional)").fill("");
  await p.getByText("Log call", { exact: true }).click();
  await expect(
    p.getByRole("article").filter({ hasText: "Private note" }),
  ).toContainText("Call after lunch");
  await expect(p.getByText("Public reply")).toBeHidden();
  await calls.click();
  await p.getByText("Mark complete").click();
  await expect(p.locator("article")).toContainText("Completed");
  await p.reload();
  await expect(p.locator("article")).toContainText("Completed");
});
