import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("Mail operations controls only simulated notifications for this workspace", async (t) => {
  const { browser, signIn, login, call } = await journey(t);
  const p = await browser.newPage();
  await signIn(p, "admin");
  await p.getByRole("link", { name: "Mail operations" }).click();
  await p.getByText("Enable customer updates").click();
  await expect(p.getByText("Disable customer updates")).toBeVisible();
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Test", body: "Body" },
    { "idempotency-key": "one" },
  );
  await p.reload();
  await expect(
    p.getByText("Notifications · 1 queued · 0 accepted"),
  ).toBeVisible();
  await p.getByText("Process notifications").click();
  await expect(
    p.getByText("Notifications · 0 queued · 1 accepted"),
  ).toBeVisible();
  await p.getByText("Disable customer updates").click();
  await expect(p.getByText("Enable customer updates")).toBeVisible();
});
