import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { publish } from "../service/articles.ts";
import { emailTicket } from "../service/email.ts";
test("a rating can be corrected on mobile after discard and reload without editing a reply", async (t) => {
  const s = await journey(t);
  const id = await emailTicket(s.db);
  await publish(
    s,
    await s.login("admin"),
    "Send a statement",
    "Open the monthly report.",
  );
  await s.db.query(
    "UPDATE workspaces SET draft_daily_limit=3 WHERE slug='north'",
  );
  const admin = await s.browser.newPage();
  await s.signIn(admin, "admin");
  await admin.goto(s.base + "/?connectors");
  await admin.getByLabel("Collect ratings").selectOption("simulated");
  await admin.getByText("Save feedback mode").click();
  await expect(admin.getByText("Feedback settings saved.")).toBeVisible();
  const p = await s.browser.newPage({ viewport: { width: 380, height: 850 } });
  await s.signIn(p, "agent");
  await p.goto(s.base + "/?ticket=" + id);
  await p.getByText("Suggest a reply", { exact: true }).click();
  await p.getByText("Discard suggestion").click();
  await expect(p.locator(".suggestion")).toContainText("discarded");
  for (const [rating, reason, version] of [
    ["helpful", "clear", "1"],
    ["unhelpful", "tone", "2"],
  ]) {
    await p.reload();
    await p.getByText("Rate a suggestion", { exact: true }).click();
    await p.getByLabel("Usefulness").selectOption(rating);
    await p.getByLabel("Rating reason").selectOption(reason);
    await p.getByText("Save rating", { exact: true }).click();
    await expect(p.getByText("Rating saved · v" + version)).toBeVisible();
    await expect(p.locator("#replies textarea")).toHaveValue("");
  }
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});
