import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { emailTicket } from "../service/email.ts";
import { publish } from "../service/articles.ts";

test("a generated suggestion has a public source, can be discarded or edited and reaches the outbox only with Send", async (t) => {
  const s = await journey(t);
  const id = await emailTicket(s.db);
  const text = "Select a date and download the document.";
  const source = await publish(
    s,
    await s.login("admin"),
    "Send a statement",
    text,
  );
  const page = await s.browser.newPage();
  await s.signIn(page, "agent");
  await page.getByRole("link", { name: /Invoice/ }).click();
  const ask = page.getByText("Suggest a reply", { exact: true });
  const area = page.getByLabel("Reply to maya@north.example");
  await expect(area).toBeVisible();
  await expect(ask).toHaveCount(0);
  await s.db.query(
    "UPDATE workspaces SET draft_daily_limit=5 WHERE slug='north'",
  );
  await page.reload();
  await area.fill("Hello! ");
  await ask.click();
  await expect(
    page.getByText("Generated locally", { exact: false }),
  ).toBeVisible();
  await expect(page.locator(".suggestion .preview")).toHaveText(text);
  const link = page.locator(".suggestion a");
  await expect(link).toHaveAttribute(
    "href",
    "/?help=north&article=" + source.id,
  );
  const open = page.waitForEvent("popup");
  await link.click();
  const tab = await open;
  await expect(tab.locator("article")).toContainText(text);
  await tab.close();
  await page.getByText("Discard suggestion").click();
  await expect(page.locator(".suggestion")).toContainText("discarded");
  await expect(area).toHaveValue("Hello! ");
  await ask.click();
  await page.getByText("Insert suggestion").click();
  await expect(area).toHaveValue("Hello! " + text);
  await area.pressSequentially(" Thanks.");
  const queued = async () =>
    (await s.db.query("SELECT * FROM mail_outbox WHERE ticket_id=$1", [id]))
      .rowCount;
  assert.equal(await queued(), 0);
  assert.equal(
    (await s.db.query("SELECT * FROM messages WHERE ticket_id=$1", [id]))
      .rowCount,
    1,
  );
  await page.getByText("Send reply").click();
  await expect(page.locator("#feedback")).toContainText("queued");
  assert.equal(await queued(), 1);
  const audit = (
    await s.db.query(
      "SELECT * FROM audit_events WHERE event LIKE 'suggestion.%' ORDER BY seq",
    )
  ).rows;
  assert.deepEqual(
    audit.map((r) => r.event),
    [
      "suggestion.generated",
      "suggestion.discard",
      "suggestion.generated",
      "suggestion.insert",
      "suggestion.sent",
    ],
  );
  assert.equal(audit[2].target_id, audit[4].target_id);
  assert.ok(!JSON.stringify(audit).includes(text));
});

test("new requester activity or withdrawal blocks stale insertion and delivery, while manual work remains available", async (t) => {
  const s = await journey(t);
  await s.db.query(
    "UPDATE workspaces SET draft_daily_limit=10 WHERE slug='north'",
  );
  const admin = await s.login("admin"),
    user = await s.login();
  const key = () => ({ "idempotency-key": randomUUID() });
  const article = await publish(s, admin, "Invoice", "Open billing.");
  const id = (
    await s.call(
      "POST",
      "/v1/me/tickets",
      user,
      { subject: "Invoice", body: "Invoice" },
      key(),
    )
  ).json().id;
  const path = "/v1/agent/tickets/" + id + "/suggestions";
  const draft = (await s.call("POST", path, admin)).json();
  assert.equal(
    (
      await s.call("POST", path + "/review", await s.login("agent"), {
        id: draft.id,
        action: "insert",
      })
    ).statusCode,
    404,
  );
  const page = await s.browser.newPage();
  await s.signIn(page, "agent");
  await page.getByRole("link", { name: /Invoice/ }).click();
  const ask = page.getByText("Suggest a reply", { exact: true });
  const insert = page.getByText("Insert suggestion");
  const area = page.locator("#replies textarea");
  await ask.click();
  await expect(insert).toBeEnabled();
  await s.call(
    "POST",
    "/v1/me/tickets/" + id + "/replies",
    user,
    { body: "Invoice please" },
    key(),
  );
  await insert.click();
  await expect(page.locator(".suggestion")).toContainText("expired");
  await expect(area).toHaveValue("");
  await page.reload();
  await ask.click();
  await insert.click();
  await expect(area).toHaveValue("Open billing.");
  await s.call(
    "POST",
    "/v1/admin/articles",
    admin,
    { id: article.id, version: 2, action: "withdraw" },
    key(),
  );
  await page.getByText("Send reply").click();
  await expect(page.getByRole("alert")).toContainText("expired");
  assert.equal(
    (await s.db.query("SELECT * FROM messages WHERE ticket_id=$1", [id]))
      .rowCount,
    2,
  );
  await area.clear();
  await area.fill("Checking this manually.");
  await page.getByText("Send reply").click();
  await expect(page.locator("#feedback")).toContainText("posted");
});
