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
  await agent.getByLabel("Reply to maya@north.example").fill("Billing tab");
  await agent.getByText("Send reply").click();
  const badge = agent.locator(".delivery");
  await expect(badge).toContainText("queued");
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
});
