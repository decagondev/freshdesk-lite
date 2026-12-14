import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { dispatchIssue } from "../../app/connectors/issues.ts";
test("admin opts in, staff preview edits and link one simulated engineering issue while preserving a reply", async (t) => {
  const { browser, signIn, call, login, db } = await journey(t);
  const p = await browser.newPage();
  await signIn(p, "admin");
  await p.getByRole("link", { name: "Connectors" }).click();
  await p.getByText("Enable GitHub").click();
  await expect(p.getByText("Disable GitHub")).toBeVisible();
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Cannot refresh", body: "Customer text" },
    { "idempotency-key": "sample" },
  );
  const page = await browser.newPage();
  await signIn(page, "agent");
  await page.getByRole("link", { name: /Cannot refresh/ }).click();
  await page.locator("#replies textarea").fill("Unsent draft");
  await page.getByText("Escalate to GitHub").click();
  const editor = page.getByLabel("Engineering summary");
  await expect(editor).toHaveValue("");
  await editor.fill("First draft");
  const preview = page.getByText("Preview issue"),
    confirm = page.getByText("Confirm issue");
  await preview.click();
  await expect(confirm).toBeVisible();
  await editor.fill("Refresh on page three");
  await expect(confirm).toBeHidden();
  await preview.click();
  await expect(page.locator("#escalation .preview")).toHaveText(
    "Refresh on page three",
  );
  const refreshed = page.waitForResponse((r) =>
    r.url().endsWith("/escalation"),
  );
  await preview.click();
  expect((await (await refreshed).json()).summary).toEqual(
    "Refresh on page three",
  );
  expect((await db.query("SELECT * FROM escalations")).rowCount).toEqual(0);
  await expect(confirm).toBeVisible();
  await confirm.click();
  await expect(page.locator("#escalation")).toContainText("Queued");
  await expect(page.locator("#replies textarea")).toHaveValue("Unsent draft");
  await dispatchIssue(db);
  await page.reload();
  await expect(
    page.getByRole("link", { name: /Open simulated issue/ }),
  ).toHaveCount(1);
  await expect(page.getByText("Escalate to GitHub")).toHaveCount(0);
});
