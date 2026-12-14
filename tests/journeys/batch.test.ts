import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("Supervisors select a page subset and changing the action discards the old preview", async (t) => {
  const s = await journey(t);
  const customer = await s.login();
  for (const subject of ["First", "Second"])
    await s.call(
      "POST",
      "/v1/me/tickets",
      customer,
      { subject, body: "Request" },
      { "idempotency-key": subject },
    );
  const p = await s.browser.newPage();
  await s.signIn(p, "admin");
  await p.getByText("Bulk changes").click();
  await p.getByLabel("Select #1").check();
  await p.getByLabel("Tag name").fill("Urgent review");
  await p.getByText("Preview selected").click();
  await expect(p.getByText("1 of 1 eligible")).toBeVisible();
  await expect(p.getByText("#1 · Add Urgent review")).toBeVisible();
  await p.getByLabel("Select #2").check();
  await expect(p.getByText("1 of 1 eligible")).toHaveCount(0);
  await p
    .getByRole("combobox", { name: "Action", exact: true })
    .selectOption("close");
  await p.getByText("Preview selected").click();
  await expect(p.getByText("0 of 2 eligible")).toBeVisible();
  await p
    .getByRole("combobox", { name: "Action", exact: true })
    .selectOption("assign");
  await p.getByLabel("New owner").selectOption({ label: "Alex" });
  await p.getByText("Preview selected").click();
  await expect(p.getByText("2 of 2 eligible")).toBeVisible();
  await p.getByText("Apply 2 eligible changes").click();
  await expect(p.getByText("2 of 2 applied")).toBeVisible();
  await p.getByText("Refresh queue").click();
  await expect(p.getByRole("link", { name: "Unassigned 0" })).toBeVisible();
  await expect(p.locator(".ticket").filter({ hasText: "Alex" })).toHaveCount(2);
  await expect(
    p.locator(".ticket").filter({ hasText: "Urgent review" }),
  ).toHaveCount(0);
});
