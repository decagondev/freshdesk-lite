import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("An administrator can register a mailbox and pause its aliases", async (t) => {
  const s = await journey(t),
    p = await s.browser.newPage();
  await s.signIn(p, "admin");
  await p.getByRole("link", { name: "Mail operations" }).click();
  await p.getByText("Register mailbox").click();
  await p.getByLabel("Primary address").fill("sales@north.example");
  await p.getByLabel(/Aliases,/).fill("ORDERS@north.example");
  await p.getByLabel("Permitted sender").fill("orders@north.example");
  await p.getByText("Register addresses").click();
  await p.getByText("sales@north.example · Active").click();
  const box = p.locator("#mailboxes details[open]");
  await expect(box.getByText(/Permitted sender ·/)).toContainText(
    "orders@north.example",
  );
  await box.getByLabel("Mailbox intake").selectOption("no");
  await box.getByText("Save mailbox").click();
  await expect(p.getByText("sales@north.example · Paused")).toBeVisible();
});
