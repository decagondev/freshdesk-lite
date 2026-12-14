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
