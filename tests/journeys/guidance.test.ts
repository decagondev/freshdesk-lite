import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { publish } from "../service/articles.ts";
test("browse labelled guidance, open a stable link and keep the report after withdrawal", async (t) => {
  const s = await journey(t);
  const admin = await s.login("admin");
  const { id, version } = await publish(
    s,
    admin,
    "Invoice help",
    "Select the PDF button.",
  );
  const user = await s.browser.newPage();
  await s.signIn(user);
  await user.getByLabel("Message", { exact: true }).fill("Keep this draft");
  await user.getByText("Search the help centre").click();
  await user.locator("#results summary").click();
  const result = user.getByRole("link", { name: /Invoice help/ });
  await expect(result).toBeVisible();
  const visitor = await s.browser.newPage();
  await visitor.goto(s.base + (await result.getAttribute("href")));
  await expect(visitor.getByText("Select the PDF button.")).toBeVisible();
  const q = user.getByRole("searchbox");
  await q.fill("Invoice");
  await q.press("Enter");
  await expect(user.locator("#results summary")).toHaveCount(0);
  await s.call(
    "POST",
    "/v1/admin/articles",
    admin,
    { id, version, action: "withdraw" },
    { "idempotency-key": "remove" },
  );
  await visitor.reload();
  await expect(visitor.getByRole("alert")).toContainText("Not found");
  await q.press("Enter");
  await expect(user.getByText(/No matching guidance/)).toBeVisible();
  await user.getByText("Continue to request").click();
  await expect(user.getByLabel("Subject")).toHaveValue("Invoice");
  await expect(user.getByLabel("Message", { exact: true })).toHaveValue(
    "Keep this draft",
  );
});
