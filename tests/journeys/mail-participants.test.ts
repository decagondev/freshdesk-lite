import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { mailbox } from "../../app/mail/provider.ts";
import { inbound } from "../service/mailbox-fixture.ts";
test("Staff see distinct copied recipients on each incoming message", async (t) => {
  const s = await journey(t);
  const first = await inbound(s, mailbox, {
    to: mailbox + ", one@local.example",
    headers: [
      "Cc: ONE@local.example, Two@local.example",
      "Bcc: invisible@local.example",
    ],
  });
  await first.process();
  await (
    await inbound(s, mailbox, {
      headers: ["In-Reply-To: " + first.internetId, "Cc: next@local.example"],
    })
  ).process();
  const p = await s.browser.newPage();
  await s.signIn(p, "agent");
  await p.getByRole("link", { name: /#1 · Help/ }).click();
  await expect(
    p.locator(".message").first().locator(".participants"),
  ).toHaveText(["To · one@local.example", "CC · two@local.example"]);
  await expect(
    p.locator(".message").last().locator(".participants"),
  ).toHaveText(["CC · next@local.example"]);
  await expect(p.getByText(/invisible@/)).toHaveCount(0);
  await expect(p.getByLabel("Reply to customer@local.example")).toBeVisible();
});
