import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { pairDesk } from "../service/case-pair.ts";
test("duplicate review names both cases and clears a stale preview before changing destination", async (t) => {
  const s = await journey(t, undefined, { merges: true });
  const { first, second } = await pairDesk(s);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 820 },
  });
  await s.signIn(page, "agent");
  await page.goto(s.base + "/?ticket=" + second.id);
  await page.getByText("Review a duplicate").click();
  const number = page.getByLabel("Ticket number to keep");
  await number.fill(String(first.number));
  await page.getByRole("button", { name: "Preview merge" }).click();
  await expect(
    page.getByText("Keep · #" + first.number + " · v1"),
  ).toBeVisible();
  await expect(
    page.getByText("Duplicate · #" + second.number + " · v1"),
  ).toBeVisible();
  await expect(page.getByText("Ready for supervisor review.")).toBeVisible();
  await number.fill(String(second.number));
  await expect(page.getByText("Ready for supervisor review.")).toHaveCount(0);
  await page.getByRole("button", { name: "Preview merge" }).click();
  await expect(page.locator("#warning")).toContainText(
    "Choose a different ticket.",
  );
});
