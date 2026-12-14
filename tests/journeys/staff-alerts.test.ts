import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { dispatchNotice } from "../../app/notifications.ts";
test("Staff choose assignment alerts and open a scoped link from the local receiver", async (t) => {
  const { browser, base, db, call, login, signIn } = await journey(t);
  const p = await browser.newPage();
  await signIn(p, "agent");
  await p.getByRole("link", { name: "My alerts" }).click();
  await p.getByLabel("A ticket is assigned to me").check();
  await p.getByText("Save alerts").click();
  await expect(p.getByText("Alert settings saved.")).toBeVisible();
  await p.reload();
  await expect(p.getByLabel("A ticket is assigned to me")).toBeChecked();
  await expect(
    p.getByLabel("A customer replies to my ticket"),
  ).not.toBeChecked();
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Agent test", body: "Private details" },
    { "idempotency-key": "one" },
  );
  await p.getByRole("link", { name: "Inbox", exact: true }).click();
  await p.getByRole("button", { name: "Claim #1" }).click();
  await expect(p.locator("#feedback")).toContainText("claimed");
  await dispatchNotice(db);
  const text = (
    await db.query("SELECT payload->>'text' AS body FROM simulated_deliveries")
  ).rows[0].body;
  const url = new URL(text.split(" ").at(-1));
  await p.goto(base + url.pathname + url.search);
  await expect(p.getByRole("heading", { name: "Agent test" })).toBeVisible();
});
