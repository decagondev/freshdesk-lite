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
test("Two team members race a claim and reconcile both queues after transfer", async (t) => {
  const { browser, signIn, login, call, db } = await journey(t);
  const admin = await login("admin");
  const roster = (await call("GET", "/v1/agent/groups", admin))
    .json()
    .staff.map(({ id }: { id: string }) => ({ id, lead: false }));
  const team = async (name: string) =>
    (
      await call(
        "POST",
        "/v1/agent/groups",
        admin,
        { action: "create", name, roster },
        { "idempotency-key": name },
      )
    ).json().id;
  const from = await team("Intake"),
    to = await team("Repairs");
  const ticket = (
    await call(
      "POST",
      "/v1/me/tickets",
      await login(),
      { subject: "Cracked screen", body: "Help" },
      { "idempotency-key": "screen" },
    )
  ).json();
  const transfer = await call(
    "PATCH",
    "/v1/agent/tickets/" + ticket.id,
    admin,
    { group_id: from },
    { "idempotency-key": "assign", "if-match": '"1"' },
  );
  assert.equal(transfer.statusCode, 200, transfer.body);
  const pages = await Promise.all([
    browser.newPage(),
    browser.newPage({ viewport: { width: 360, height: 730 } }),
  ]);
  await Promise.all(
    pages.map(async (p, i) => {
      await signIn(p, i ? "admin" : "agent");
      await p.getByRole("link", { name: "Unassigned 1" }).click();
      await p.getByLabel("Support group").selectOption(from);
      await p.getByText("Apply", { exact: true }).click();
      await expect(p).toHaveURL(/group=/);
      await expect(p.getByRole("button", { name: "Claim #1" })).toBeVisible();
    }),
  );
  await Promise.all(
    pages.map((p) => p.getByRole("button", { name: "Claim #1" }).click()),
  );
  const results = await Promise.all(
    pages.map(async (p) => {
      await expect(p.locator("#feedback")).toHaveText(/claimed|changed/);
      await expect(p.locator("[aria-current]")).toHaveText("Unassigned 0");
      await expect(p.getByLabel("Support group")).toHaveValue(from);
      const won = (await p.locator("#feedback").innerText()).includes(
        "claimed",
      );
      await expect(
        p.getByRole("link", { name: "Mine " + (won ? 1 : 0) }),
      ).toBeVisible();
      return won;
    }),
  );
  assert.deepEqual([...results].sort(), [false, true]);
  const winner = pages[results.indexOf(true)];
  await winner.getByRole("link", { name: "Mine 1" }).click();
  await winner.getByRole("link", { name: /Cracked screen/ }).click();
  await winner.getByLabel("Support group").selectOption(to);
  await winner.getByLabel("Assignee").selectOption("");
  await winner.getByText("Save changes").click();
  await expect(winner.locator("#feedback")).toHaveText("Changes saved.");
  await winner.getByRole("link", { name: "← Inbox" }).click();
  await Promise.all(
    pages.map(async (p) => {
      await p.getByRole("link", { name: "Refresh" }).click();
      await expect(p.getByRole("link", { name: "All 0" })).toBeVisible();
      await expect(p.getByRole("link", { name: "Mine 0" })).toBeVisible();
      await p.getByLabel("Support group").selectOption(to);
      await p.getByText("Apply", { exact: true }).click();
      await expect(p.getByRole("link", { name: "Unassigned 1" })).toBeVisible();
      await expect(p.getByRole("link", { name: "All 1" })).toBeVisible();
      assert.ok(
        await p.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
    }),
  );
  assert.equal((await db.query("SELECT * FROM ticket_changes")).rowCount, 3);
});
