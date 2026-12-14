import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { configure } from "../service/form-fixture.ts";
test("Restore a bookmarked personal queue and identify a retired type", async (t) => {
  const s = await journey(t);
  const { browser, signIn, login, call } = s;
  const { type_id, publish, config } = await configure(s);
  const id = (
    await call(
      "POST",
      "/v1/me/tickets",
      await login(),
      { subject: "Parts delivery", body: "Help" },
      { "idempotency-key": "one" },
    )
  ).json().id;
  await call(
    "PATCH",
    "/v1/agent/tickets/" + id,
    await login("admin"),
    { tags: { add: ["Parts"] }, priority: "high" },
    { "idempotency-key": "tag", "if-match": '"1"' },
  );
  const page = await browser.newPage({ viewport: { width: 370, height: 800 } });
  await signIn(page, "agent");
  await page.getByRole("link", { name: "Unassigned 1" }).click();
  await page.getByLabel("Request type").selectOption(type_id);
  await page
    .getByRole("combobox", { name: "Tag", exact: true })
    .selectOption({ label: "Parts" });
  await page.getByLabel("Priority").selectOption("high");
  await page.getByText("Personal views (0)").click();
  await page.getByLabel("View name").fill("Critical parts");
  await page.getByText("Save current filters").click();
  await expect(
    page.getByRole("heading", { name: "Critical parts" }),
  ).toBeVisible();
  const bookmark = page.url();
  await page.getByRole("link", { name: /Parts delivery/ }).click();
  await page.getByRole("link", { name: "← Inbox" }).click();
  await expect(page).toHaveURL(bookmark);
  await expect(page.getByLabel("Priority")).toHaveValue("high");
  await expect(page.getByLabel("Request type")).toHaveValue(type_id);
  await expect(page.locator("[aria-current]")).toHaveText("Unassigned 1");
  const current = await publish("forms", {
    action: "default",
    version: config.version,
    id: null,
  });
  const { id: type, active, ...form } = current.types[0];
  await publish("forms", {
    action: "update",
    id: type,
    version: current.version,
    active: false,
    form,
  });
  await page.goto(bookmark);
  await expect(
    page.getByText(/Type retired or unavailable. No results/),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "All 0" })).toBeVisible();
  await expect(page.locator(".ticket")).toHaveCount(0);
  await expect(
    page.getByLabel("Request type").locator("option:checked"),
  ).toHaveText("Retired or unavailable");
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.getByText("Delete view").click();
  await expect(page.getByText("Personal views (0)")).toBeVisible();
});
