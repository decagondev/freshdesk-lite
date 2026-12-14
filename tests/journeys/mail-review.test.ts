import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { held } from "../service/email.ts";

test("admin pauses local dispatch and releases a validated held message", async (t) => {
  const { db, browser, signIn } = await journey(t);
  await held(db);
  const admin = await browser.newPage({
    viewport: { width: 375, height: 810 },
  });
  await signIn(admin, "admin");
  await admin.getByText("Mail operations").click();
  await admin.getByText("Pause sending").click();
  await expect(admin.getByText("Resume sending")).toBeVisible();
  await admin.getByRole("combobox", { name: "Decision" }).selectOption("new");
  await admin.getByLabel("Reason for review").fill("Confirmed with customer");
  await admin.getByText("Record decision").click();
  await expect(admin.locator("#feedback")).toContainText("No email sent");
  await expect(admin.getByText(/No messages waiting/)).toBeVisible();
  await admin.getByRole("navigation").getByText("Inbox").click();
  await expect(
    admin.getByRole("link", { name: /Unknown reference/ }),
  ).toBeVisible();
});
