import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("Administrator narrows an active agent session and deliberately permits unassigned work", async (t) => {
  const { signIn, browser, login, call } = await journey(t);
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "General help", body: "Request" },
    { "idempotency-key": "one" },
  );
  const admin = await browser.newPage(),
    agent = await browser.newPage();
  await signIn(agent, "agent");
  await expect(agent.getByRole("link", { name: /General help/ })).toBeVisible();
  await signIn(admin, "admin");
  await admin.getByRole("link", { name: "Staff access" }).click();
  await admin.getByText("Alex · workspace").click();
  await admin.getByLabel("Ticket access").selectOption("restricted");
  await admin.getByText("Save access").click();
  await admin.getByText("Alex · restricted").click();
  await agent.reload();
  await expect(agent.getByRole("link", { name: "All 0" })).toBeVisible();
  await admin.getByLabel("Include unassigned tickets").check();
  await admin.getByLabel(/Include other groups/).check();
  await Promise.all([
    admin.waitForEvent("load"),
    admin.getByText("Save access").click(),
  ]);
  await agent.reload();
  await agent.getByRole("button", { name: "Claim #1" }).click();
  await expect(agent.locator("#feedback")).toContainText("claimed");
  await agent.getByRole("link", { name: /General help/ }).click();
  await expect(
    agent.getByRole("heading", { name: "General help" }),
  ).toBeVisible();
});
