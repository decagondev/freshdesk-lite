import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { configureVoice, receiveCall } from "../../app/voice.ts";
test("staff explicitly confirms a missed call and sees a later provider correction", async (t) => {
  const { db, signIn, browser } = await journey(t);
  await configureVoice(db, "north", true);
  const event = {
    call: "demo01",
    state: "missed",
    at: new Date().toISOString(),
  };
  await receiveCall(db, "north", event);
  const p = await browser.newPage();
  await signIn(p, "agent");
  const calls = p.getByRole("link", { name: "Calls", exact: true });
  await calls.click();
  await p.getByLabel("Missed call to review").selectOption(event.call);
  await expect(p.getByLabel("Outcome")).toHaveValue("missed");
  await expect(p.getByLabel("Outcome")).toBeDisabled();
  await p
    .getByLabel("Callback (required", { exact: false })
    .fill("2030-12-20T14:00");
  await p.getByLabel("Private summary").fill("Check support line");
  await p.getByText("Confirm callback").click({ timeout: 6000 });
  await expect(p.getByRole("article").last()).toContainText(
    "Check support line",
  );
  await receiveCall(db, "north", { ...event, state: "completed" });
  await configureVoice(db, "north", false);
  await calls.click();
  await expect(p.locator("article")).toHaveCount(1);
  await expect(p.locator("article")).toContainText("Check before calling back");
  await expect(p.getByLabel("Missed call to review")).toHaveCount(0);
});
