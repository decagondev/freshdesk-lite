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
