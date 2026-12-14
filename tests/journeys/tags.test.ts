import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("Review and remove tags from a ticket without losing a concurrent addition", async (t) => {
  const { call, login, browser, signIn } = await journey(t);
  const created = await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Labels", body: "Request" },
    { "idempotency-key": "one" },
  );
  const p = await browser.newPage();
  await signIn(p, "agent");
  await p.getByRole("link", { name: /Labels/ }).click();
  const tags = p.getByLabel("Tags", { exact: true });
  const save = p.getByText("Save changes");
  await tags.fill("Parts, PARTS");
  await save.click();
  await expect(tags).toHaveValue("Parts");
  await tags.fill("");
  await call(
    "PATCH",
    "/v1/agent/tickets/" + created.json().id,
    await login("admin"),
    { tags: { add: ["Review"] } },
    { "idempotency-key": "other", "if-match": '"2"' },
  );
  await save.click();
  await expect(p.locator("#feedback")).toContainText("This ticket changed");
  await expect(tags).toHaveValue("Review");
  await save.click();
  await p.getByText("Property history (3)").click();
  await expect(p.getByText(/removed Parts/)).toBeVisible();
  await p.getByRole("link", { name: "← Inbox" }).click();
  await expect(p.locator(".ticket")).toContainText("Review");
  await expect(p.locator(".ticket")).not.toContainText("Parts");
});
