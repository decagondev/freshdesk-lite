import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { configure } from "../service/form-fixture.ts";
test("Staff review conflicting field edits and retry only their own answer", async (t) => {
  const s = await journey(t);
  const { call, login, browser, signIn } = s;
  const { admin, config, checked } = await configure(s);
  const created = await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Check stock", body: "Help" },
    { "idempotency-key": "new" },
  );
  const p = await browser.newPage();
  await signIn(p, "agent");
  await p.getByRole("link", { name: /Check stock/ }).click();
  const amount = p.getByLabel("Quantity");
  await amount.fill("0");
  await expect(p.getByText("Internal key")).toHaveCount(0);
  await call(
    "PATCH",
    "/v1/agent/tickets/" + created.json().id,
    admin,
    { answers: { [checked.id]: false }, form_version: config.version },
    { "idempotency-key": "review", "if-match": '"1"' },
  );
  await p.getByText("Save changes").click();
  await expect(p.locator("#feedback")).toContainText("This ticket changed");
  await expect(amount).toHaveValue("0");
  await expect(p.getByLabel("Reviewed")).toHaveValue("false");
  await p.getByText("Save changes").click();
  await expect(p.locator("#feedback")).toHaveText("Changes saved.");
  await p.getByText("Answer history (2)").click();
  await expect(p.getByText(/Quantity from empty to 0/)).toBeVisible();
  await expect(p.getByText(/Reviewed from empty to false/)).toBeVisible();
});
