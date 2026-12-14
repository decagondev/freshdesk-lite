import { recordFeedback } from "../../app/mail/feedback.ts";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { emailTicket, due } from "../service/email.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { localSender } from "../../app/mail/simulator.ts";

test("staff see the simulated destination and queued, uncertain and accepted states", async (t) => {
  const { db, browser, signIn } = await journey(t);
  await emailTicket(db);
  const agent = await browser.newPage();
  await signIn(agent, "agent");
  await agent.getByRole("link", { name: /Invoice/ }).click();
  await expect(agent.locator(".composer")).toContainText(
    "From · help@pilot.north.example",
  );
  await agent.getByLabel("Reply to maya@north.example").fill("Billing tab");
  await agent.getByText("Send reply").click();
  const badge = agent.locator(".delivery");
  await expect(badge).toContainText("queued");
  await db.query("UPDATE mailboxes SET active=false");
  await agent.reload();
  await expect(agent.getByText("Send reply")).toBeDisabled();
  await expect(agent.locator("#replies")).toContainText(
    "Queued replies will wait",
  );
  await db.query("UPDATE mailboxes SET active=true");
  await dispatch(db, {
    async send() {
      throw Error("Uncertain");
    },
  });
  await agent.reload();
  await expect(badge).toContainText("uncertain");
  await due(db);
  await dispatch(db, localSender(db));
  await agent.reload();
  await expect(badge).toContainText("accepted");
  const {
    rows: [job],
  } = await db.query("SELECT provider_id FROM mail_outbox");
  await recordFeedback(
    db,
    {
      eventId: "one",
      providerId: job.provider_id,
      recipient: "maya@north.example",
      outcome: "complaint",
    },
    randomUUID(),
  );
  await agent.reload();
  await expect(agent.getByText("Send reply")).toBeDisabled();
  await expect(agent.locator("#replies")).toContainText(
    "Email blocked after a complaint",
  );
  await agent.getByText("Delivery history", { exact: true }).click();
  await expect(agent.locator(".message li")).toContainText("complaint");
  await agent
    .getByRole("button", { name: "Private note", exact: true })
    .click();
  await expect(agent.getByText("Add private note")).toBeEnabled();
});
test("editing the CC list or draft resets confirmation and copies never carry over", async (t) => {
  const { db, browser, signIn } = await journey(t);
  await emailTicket(db);
  const page = await browser.newPage({ viewport: { width: 380, height: 800 } });
  await signIn(page, "agent");
  await page.getByRole("link", { name: /Invoice/ }).click();
  const cc = page.getByLabel("CC (optional)");
  const draft = page.getByLabel("Reply to maya@north.example");
  await draft.fill("First");
  await cc.fill("removed@north.example");
  const review = page.getByRole("button", { name: "Review recipients" });
  await review.click();
  const confirm = page.getByRole("button", { name: "Confirm and send" });
  await expect(confirm).toBeVisible();
  await cc.fill("next@north.example");
  await review.click();
  await expect(page.locator("#audience")).toContainText("next@north.example");
  await expect(page.locator("#audience")).not.toContainText("removed@");
  await draft.fill("Ready");
  await review.click();
  await expect(confirm).toBeVisible();
  expect((await db.query("SELECT * FROM mail_outbox")).rowCount).toBe(0);
  await confirm.click();
  await expect(page.locator(".message")).toHaveCount(2);
  await expect(
    page.getByText("CC · next@north.example · queued"),
  ).toBeVisible();
  await expect(cc).toHaveValue("");
  await expect(page.getByText("Send reply")).toBeVisible();
});
test("staff preview a public quotation and see exactly who gets it", async (t) => {
  const { db, browser, signIn } = await journey(t);
  await emailTicket(db);
  const page = await browser.newPage({ viewport: { width: 380, height: 800 } });
  await signIn(page, "agent");
  await page.getByRole("link", { name: /Invoice/ }).click();
  await page.getByLabel("Reply to maya@north.example").fill("**Ready**");
  await page.getByLabel("CC (optional)").fill("new@north.example");
  const quote = page.getByLabel("Quote a public message");
  await quote.selectOption({ index: 1 });
  await page.getByText("Review recipients").click();
  await expect(page.locator("#audience blockquote")).toHaveText(
    "Please send a statement",
  );
  await expect(
    page.getByText("Quotation only for · maya@north.example", { exact: true }),
  ).toBeVisible();
  await quote.selectOption("");
  await expect(page.locator("#audience")).toBeEmpty();
  await quote.selectOption({ index: 1 });
  await page.getByText("Review recipients").click();
  await page.getByText("Confirm and send").click();
  await expect(page.locator(".message")).toHaveCount(2);
  await expect(quote).toHaveValue("");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(380);
});
