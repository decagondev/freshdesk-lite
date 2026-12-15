import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { publish } from "../service/articles.ts";
import { staffDesk } from "../service/internal.ts";
test("staff excerpts stay in private notes and withdrawn results cannot replace a public draft", async (t) => {
  const s = await journey(t);
  const { toggle, admin, post, edit, guide } = await staffDesk(s);
  await toggle(true);
  const copy = await edit({ ...(await edit(guide)), action: "approve" });
  const article = await publish(s, admin, guide.title, "Open Billing.");
  const id = (
    await post("/v1/me/tickets", await s.login(), {
      subject: "Question",
      body: "Invoice",
    })
  ).json().id;
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 850 },
  });
  await s.signIn(page, "agent");
  await page.goto(s.base + "/?ticket=" + id);
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const reply = page.locator("#replies textarea"),
    note = page.locator("#notes textarea");
  const find = async (staff: boolean) => {
    const host = page.locator(staff ? "#note-tools" : "#reply-tools");
    const panel = host.locator("[data-guides]");
    await panel.locator("summary").click();
    await panel.locator("input").fill("Invoice");
    await click("Find excerpts");
    await panel.locator("select").selectOption("0");
    await expect(panel.locator(".guide-preview")).toHaveText(
      staff ? guide.body : "Open Billing.",
    );
  };
  await reply.fill("Hello. ");
  await click("Private note");
  await find(true);
  await click("Insert into private note");
  await expect(note).toHaveValue(guide.body);
  await find(true);
  await edit({ ...copy, action: "withdraw" });
  await click("Insert into private note");
  await expect(
    page.getByText("Excerpt unavailable. Search again."),
  ).toBeVisible();
  await click("Public reply");
  await expect(reply).toHaveValue("Hello. ");
  await find(false);
  const insert = "Reviewed · insert excerpt into reply";
  await expect(reply).toHaveValue("Hello. ");
  await click(insert);
  await expect(reply).toHaveValue("Hello. Open Billing.");
  await reply.fill("Updated");
  await find(false);
  await post("/v1/admin/articles", admin, {
    action: "withdraw",
    id: article.id,
    version: article.version,
  });
  await click(insert);
  await expect(
    page.getByText("Excerpt unavailable. Search again."),
  ).toBeVisible();
  await expect(reply).toHaveValue("Updated");
  await expect(note).toHaveValue(guide.body);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
