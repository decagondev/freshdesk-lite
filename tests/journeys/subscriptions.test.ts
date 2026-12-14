import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { integration } from "../service/client.ts";
import { files } from "../service/documents.ts";
import {
  prepareReferences,
  deliverReference,
} from "../../app/integration/delivery.ts";
test("an administrator can pause, rotate, resume and reconcile simulated change delivery", async (t) => {
  const s = await journey(t);
  await integration(s).issue(await s.login("admin"), ["read"]);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 800 },
  });
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Connectors" }).click();
  await page.getByText("Change subscriptions").click();
  await page.getByText("New subscription").click();
  await page.getByRole("button", { name: "Subscribe" }).click();
  const feedback = page.locator("#feedback");
  await expect(feedback).toContainText("active");
  await files(s).post("/v1/me/tickets", await s.login(), {
    subject: "Private subject",
    body: "Private message",
  });
  await prepareReferences(s.db);
  const manage = async (label: string) => {
    await page.getByText("Manage subscription").click();
    await page.getByRole("button", { name: label }).click();
  };
  await manage("Pause subscription");
  await expect(feedback).toContainText("paused");
  expect(await deliverReference(s.db)).toBeNull();
  await manage("Rotate signing key");
  await expect(page.locator("#streams")).toContainText("Signing key v2");
  await manage("Resume subscription");
  await expect(feedback).toContainText("active");
  expect(await deliverReference(s.db, "lost")).toBe("queued");
  await page.reload();
  await page.getByText(/Delivery history \(/).click();
  await page.getByRole("button", { name: "Reconcile" }).click();
  await expect(feedback).toContainText("delivered");
  await expect(page.locator("#streams")).not.toContainText("Private");
  await manage("Remove subscription");
  await expect(feedback).toContainText("removed");
});
