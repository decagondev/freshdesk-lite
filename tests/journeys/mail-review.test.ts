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
  // A slow directory must not expose a live-looking pause form before its handler is attached.
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await admin.route("**/v1/admin/mailboxes", async (route) => {
    await pending;
    await route.continue();
  });
  const loading = admin.waitForRequest("**/v1/admin/mailboxes");
  await admin.getByText("Mail operations").click();
  await loading;
  await expect(admin.getByText("Pause sending")).toHaveCount(0);
  release();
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
