import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { runNext } from "../../app/schedule/queue.ts";
test("an administrator queues, pauses and resumes a harmless delayed check", async (t) => {
  const s = await journey(t);
  const owner = await s.login();
  const w = (await s.call("GET", "/v1/me", owner)).json().workspace_id;
  const { number } = (
    await s.call(
      "POST",
      "/v1/me/tickets",
      owner,
      { subject: "Test", body: "Check" },
      { "idempotency-key": "create" },
    )
  ).json();
  const page = await s.browser.newPage();
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Workflows" }).click();
  await page.getByText("Test the worker").click();
  await page.getByLabel("Test ticket number").fill(String(number));
  await page.getByText("Queue check").click();
  await expect(page.locator("#schedule")).toContainText("probe · waiting");
  await page.getByText("Pause scheduled actions").click();
  await expect(page.getByText("Resume scheduled actions")).toBeVisible();
  const worker = () =>
    runNext(s.db, w, undefined, () => new Date(Date.now() + 90000));
  expect(await worker()).toBeNull();
  await page.getByText("Resume scheduled actions").click();
  await expect(page.getByText("Pause scheduled actions")).toBeVisible();
  expect(await worker()).toBe("done");
  await page.getByText("Refresh actions").click();
  await expect(page.locator("#schedule")).toContainText("probe · done");
  expect((await s.db.query("SELECT * FROM notification_outbox")).rowCount).toBe(
    0,
  );
});
