import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { dispatch } from "../../app/connectors/worker.ts";
test("admin pauses, resumes and replays a failed local delivery from review", async (t) => {
  const { signIn, browser, db, call, login } = await journey(t);
  const p = await browser.newPage();
  await signIn(p, "admin");
  await p.getByRole("link", { name: "Connectors" }).click();
  const events = p.locator("section").filter({ hasText: "local-events" });
  await events.getByText("Enable").click();
  await events.getByText("Pause").click();
  await events.getByText("Resume").click();
  await expect(events.getByText("Pause")).toBeVisible();
  await call(
    "POST",
    "/v1/me/tickets",
    await login(),
    { subject: "Example", body: "Support" },
    { "idempotency-key": "once" },
  );
  await dispatch(db, async () => "rejected");
  await p.getByRole("link", { name: "Refresh" }).click();
  await p.getByRole("button", { name: "Replay" }).click();
  await expect(p.locator("article")).toContainText("queued");
  await dispatch(db);
  await p.reload();
  await expect(p.locator("article")).toContainText("delivered");
  await expect(p.locator("article")).toContainText("Replays 1");
});
test("select a simulated Slack channel, resolve destination errors and switch off", async (t) => {
  const { browser, signIn, login, db, call } = await journey(t);
  const p = await browser.newPage();
  await signIn(p, "admin");
  await p.getByRole("link", { name: "Connectors" }).click();
  const save = p.getByText("Save channel");
  await p.getByLabel("Slack channel").selectOption("#support");
  await save.click();
  await expect(p.getByText("Sending locally to #support")).toBeVisible();
  const header = { "idempotency-key": "slack-test", "if-match": '"1"' };
  const ticket = (
    await call(
      "POST",
      "/v1/me/tickets",
      await login(),
      { subject: "Example", body: "Synthetic" },
      header,
    )
  ).json();
  await call(
    "PATCH",
    "/v1/agent/tickets/" + ticket.id,
    await login("agent"),
    { priority: "urgent" },
    header,
  );
  await dispatch(db, async () => "rejected");
  await p.reload();
  await expect(p.locator("article")).toContainText("Configuration error");
  await p.getByText("Check receipt and retry if absent").click();
  await expect(p.locator("article")).toContainText("queued");
  await p.getByLabel("Slack channel").selectOption("");
  await save.click();
  await expect(p.locator("article")).toContainText("cancelled");
  await expect(p.getByText("Alerts off")).toBeVisible();
});
