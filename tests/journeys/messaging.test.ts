import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { configureMessaging, dispatchMessage } from "../../app/messaging.ts";
import { receiveMessage } from "../../app/messaging-inbound.ts";
test("messaging composer displays eligibility, sent receipt and opt-out with private notes still available", async (t) => {
  const { db, browser, signIn } = await journey(t);
  await configureMessaging(db, "north", true);
  const contact = { sender: "visitor-one", verified: true };
  const input = {
    ...contact,
    kind: "message",
    conversation: "ticket-one",
    providerId: "one",
    text: "Hi",
  };
  await receiveMessage(db, "north", input);
  const p = await browser.newPage();
  await signIn(p, "agent");
  await p.getByRole("link", { name: /Messaging enquiry/ }).click();
  const send = p.getByText("Send reply");
  await expect(send).toBeDisabled();
  await expect(p.locator("#replies")).toContainText("No current opt-in");
  await receiveMessage(db, "north", {
    ...contact,
    kind: "opt_in",
    providerId: "consent",
  });
  await p.reload();
  await expect(p.locator("#replies")).toContainText("Eligible until");
  await p.locator("#replies textarea").fill("Hello there");
  await send.click();
  await expect(p.locator("article").last()).toContainText(
    "Simulated messaging · queued",
  );
  await dispatchMessage(db);
  await receiveMessage(db, "north", {
    ...input,
    providerId: "two",
    text: "Stop",
  });
  await p.reload();
  await expect(p.getByText("Simulated messaging · sent")).toBeVisible();
  await expect(send).toBeDisabled();
  await p.getByRole("button", { name: "Private note" }).click();
  await expect(p.getByText("Add private note")).toBeEnabled();
});
