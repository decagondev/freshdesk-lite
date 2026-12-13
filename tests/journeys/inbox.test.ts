import test from "node:test";
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";

test("two staff claim the same filtered ticket and keep their queue after refresh", async (t) => {
  const { browser, signIn, login, call, db } = await journey(t);
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Missing receipt", body: "Please help" },
    { "idempotency-key": "one" },
  );
  const pages = await Promise.all([
    browser.newPage(),
    browser.newPage({ viewport: { width: 360, height: 720 } }),
  ]);
  await Promise.all(
    pages.map(async (p, i) => {
      await signIn(p, i ? "admin" : "agent");
      await p.getByRole("link", { name: "Unassigned 1" }).click();
      await p
        .getByRole("combobox", { name: "Status", exact: true })
        .selectOption("open");
      await p
        .getByRole("combobox", { name: "Priority", exact: true })
        .selectOption("normal");
      await p.getByText("Apply", { exact: true }).click();
      await expect(p.getByText("Claim", { exact: true })).toBeVisible();
    }),
  );
  await Promise.all(
    pages.map((p) => p.getByText("Claim", { exact: true }).click()),
  );
  const outcomes = [];
  for (const p of pages) {
    await expect(p.locator("#feedback")).toHaveText(/claimed|changed/);
    outcomes.push(await p.locator("#feedback").innerText());
    await expect(p.getByRole("link", { name: "Unassigned 0" })).toBeVisible();
    await expect(
      p.getByRole("combobox", { name: "Status", exact: true }),
    ).toHaveValue("open");
    await expect(
      p.getByRole("combobox", { name: "Priority", exact: true }),
    ).toHaveValue("normal");
    await expect(p.locator("[aria-current]")).toHaveText("Unassigned 0");
    await expect(
      p.getByRole("link", {
        name: outcomes.at(-1)?.includes("claimed") ? "Mine 1" : "Mine 0",
      }),
    ).toBeVisible();
    assert.ok(
      await p.evaluate(() => document.body.scrollWidth <= window.innerWidth),
    );
  }
  assert.equal(outcomes.filter((x) => x.includes("claimed")).length, 1);
  assert.equal((await db.query("SELECT * FROM ticket_changes")).rowCount, 1);
});
