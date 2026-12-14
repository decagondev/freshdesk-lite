import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("staff page through customer and company cases without disturbing a draft", async (t) => {
  const { browser, login, call, signIn, db } = await journey(t);
  const who = await login();
  await db.query(`WITH org AS (INSERT INTO companies(workspace_id,name) SELECT id,'Blue Green' FROM workspaces WHERE slug='north' RETURNING id,workspace_id)
 UPDATE contacts c SET company_id=org.id FROM org WHERE c.workspace_id=org.workspace_id`);
  for (let i = 1; i <= 7; i++)
    await call(
      "POST",
      "/v1/me/tickets",
      who,
      { subject: "Enquiry " + i, body: "Question" },
      { "idempotency-key": "case" + i },
    );
  const p = await browser.newPage();
  await signIn(p, "agent");
  await p.getByRole("link", { name: /Enquiry 7/ }).click();
  const draft = p.locator("#replies textarea");
  await draft.fill("Keep my text");
  await p.getByText("Customer history").click();
  const customer = p.locator("details").filter({ hasText: "Customer history" });
  await expect(customer.getByRole("link")).toHaveCount(5);
  await customer.getByText("Load older cases").click();
  await expect(customer.getByRole("link")).toHaveCount(6);
  await expect(customer.getByRole("link").last()).toContainText("Enquiry 1");
  await p.getByText("Company history · Blue Green").click();
  const company = p.locator("details").filter({ hasText: "Company history" });
  await expect(company).toContainText("6 other cases");
  await expect(company.getByRole("link").first()).toContainText("open");
  await expect(company.getByRole("link").first()).toHaveAttribute(
    "target",
    "_blank",
  );
  await expect(draft).toHaveValue("Keep my text");
  const portal = await browser.newPage();
  await signIn(portal);
  await portal.getByRole("link", { name: "My requests" }).click();
  await portal.getByRole("link", { name: /Enquiry 7/ }).click();
  await expect(
    portal.getByRole("heading", { name: "Enquiry 7" }),
  ).toBeVisible();
  await expect(portal.locator("body")).not.toContainText("Company history");
});
