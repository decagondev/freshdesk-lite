import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { classifyDesk } from "../service/classify.ts";
test("review a local match and explicitly apply it while keeping a separate reply", async (t) => {
  const s = await journey(t);
  const { create, productId } = await classifyDesk(s);
  const id = (await create("My desktop freezes")).split("/").at(-1);
  const p = await s.browser.newPage({ viewport: { width: 380, height: 820 } });
  await s.signIn(p, "admin");
  await p.goto(s.base + "/?connectors");
  await p.getByRole("button", { name: "Enable classification" }).click();
  await expect(
    p.getByRole("button", { name: "Disable classification" }),
  ).toBeVisible();
  await p.goto(s.base + "/?ticket=" + id);
  const draft = p.locator("#replies textarea"),
    answer = p.locator('[name="answer_' + productId + '"]');
  await draft.fill("Unsent work");
  await p.getByRole("button", { name: "Suggest classification" }).click();
  await expect(p.getByText(/only matching choice/)).toBeVisible();
  await expect(answer).toHaveValue("");
  await p.getByRole("button", { name: "Confirm classification" }).click();
  await expect(p.locator("#feedback")).toHaveText("Classification updated.");
  await expect(answer).toHaveValue("desk");
  await expect(draft).toHaveValue("Unsent work");
});
