import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { pairDesk } from "../service/case-pair.ts";
test("staff can follow, remove and re-add a relationship without mixing conversations", async (t) => {
  const s = await journey(t, undefined, { links: true });
  const { first, second } = await pairDesk(s);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "agent");
  await page.goto(s.base + "/?ticket=" + first.id);
  await page.getByText("Related requests", { exact: true }).click();
  async function add() {
    await page.getByLabel("Other ticket number").fill(String(second.number));
    await page.getByLabel("Reason for linking").fill("Similar symptom");
    await page.getByRole("button", { name: "Link request" }).click();
    await expect(page.getByText("Link saved.")).toBeVisible();
  }
  await add();
  await page.getByText("Remove link", { exact: true }).click();
  await page.getByLabel("Reason for removal").fill("Check");
  await page.getByRole("button", { name: "Remove relationship" }).click();
  await expect(page.getByText("Link removed.")).toBeVisible();
  await add();
  await page.getByRole("link", { name: /Companion case/ }).click();
  await expect(
    page.getByRole("heading", { name: "Companion case" }),
  ).toBeVisible();
  await page.getByText("Related requests", { exact: true }).click();
  await expect(page.getByRole("link", { name: /Main case/ })).toBeVisible();
  await expect(page.getByText("Main case message")).toHaveCount(0);
});
