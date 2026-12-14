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
test("workflow preview and publication flag a waiting ticket to staff only", async (t) => {
  const s = await journey(t);
  const { executeWaiting } = await import("../../app/schedule/apply.ts");
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Workflows" }).click();
  await page.getByText("Waiting and resolution rules").click();
  const form = page.locator("#rule-remind");
  await form.getByLabel("Reminder setting").selectOption("on");
  await form.getByLabel("Elapsed hours").fill("24");
  await form.getByText("Preview from now").click();
  await expect(form).toContainText("24 elapsed hours");
  await form.getByText("Save rule").click();
  await expect(page.locator("#schedule-feedback")).toContainText("Rule saved");
  const owner = await s.login(),
    agent = await s.login("agent");
  const w = (await s.call("GET", "/v1/me", owner)).json().workspace_id;
  const { id } = (
    await s.call(
      "POST",
      "/v1/me/tickets",
      owner,
      { subject: "Waiting case", body: "Details" },
      { "idempotency-key": "create" },
    )
  ).json();
  await s.call(
    "PATCH",
    "/v1/agent/tickets/" + id,
    agent,
    { status: "pending" },
    { "if-match": '"1"', "idempotency-key": "wait" },
  );
  expect(
    await runNext(
      s.db,
      w,
      executeWaiting,
      () => new Date(Date.now() + 90000000),
    ),
  ).toBe("done");
  await page.getByRole("link", { name: "Inbox", exact: true }).click();
  await expect(page.getByText(/Follow-up due/)).toBeVisible();
  await page.getByRole("link", { name: /Waiting case/ }).click();
  await expect(page.getByText(/Review this waiting request/)).toBeVisible();
});
