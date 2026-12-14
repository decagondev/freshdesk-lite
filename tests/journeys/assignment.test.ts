import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";

test("Dispatch to a team and transfer without carrying an ineligible owner", async (t) => {
  const { browser, signIn, call, login } = await journey(t);
  const admin = await login("admin");
  const staff = (await call("GET", "/v1/agent/groups", admin)).json().staff;
  for (const [index, name] of ["Returns", "Delivery"].entries()) {
    await call(
      "POST",
      "/v1/agent/groups",
      admin,
      { action: "create", name, roster: [{ id: staff[index].id, lead: true }] },
      { "idempotency-key": name },
    );
  }
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Check parcel", body: "Help" },
    { "idempotency-key": "request" },
  );
  const page = await browser.newPage();
  await signIn(page, "agent");
  await page.getByRole("link", { name: /Check parcel/ }).click();
  const group = page.getByLabel("Support group"),
    owner = page.getByLabel("Assignee");
  await group.selectOption({ label: "Returns" });
  await owner.selectOption({ label: "Alex" });
  await page.getByText("Save changes").click();
  await expect(page.getByText("Property history (1)")).toBeVisible();
  await expect(owner).toHaveValue(staff[0].id);
  await group.selectOption({ label: "Delivery" });
  await expect(owner).toHaveValue("");
  await expect(owner.locator("option", { hasText: "Alex" })).toBeDisabled();
  await page.getByText("Save changes").click();
  await page.getByText("Property history (2)").click();
  await expect(
    page.getByText(
      /group from Returns to Delivery, owner from Alex to unassigned/,
    ),
  ).toBeVisible();
  await expect(owner).toHaveValue("");
});
