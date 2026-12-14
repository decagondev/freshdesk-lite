import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("agent accepts chats, visitor retries after losing the response and receives an agent reply", async (t) => {
  const { base, browser, signIn, mailbox, db } = await journey(t);
  const staff = await browser.newPage(),
    p = await browser.newPage();
  await signIn(staff, "agent");
  await staff.getByText("Take chats for 15 minutes").click();
  await expect(staff.getByText("Go offline")).toBeVisible();
  await p.goto(base + "/support/demo");
  await p.getByText("Get help").click();
  const f = p.frameLocator("iframe");
  await f.getByLabel("Email address").fill("requester@north.example");
  await f.getByText("Send verification code").click();
  await expect(f.getByLabel("Verification code")).toBeVisible();
  await f.getByLabel("Verification code").fill(mailbox.at(-1)!.code);
  await f.getByLabel("Subject").fill("Chat question");
  await f.getByLabel("Message", { exact: true }).fill("Hello");
  await f.getByLabel("Chat now", { exact: false }).check();
  await f.getByText("Submit request").click();
  await expect(f.getByRole("log")).toContainText("Hello");
  let lost = false;
  let replay:
    | { session: string; client: string; body: string; action: string }
    | undefined;
  await p.route("**/v1/widget/chat", async (r) => {
    if (!lost && r.request().postDataJSON().action === "send") {
      lost = true;
      replay = r.request().postDataJSON();
      await r.fetch();
      await r.abort();
    } else await r.continue();
  });
  await f.getByLabel("Chat message").fill("What next?");
  await f.getByText("Send message").click();
  await expect(f.getByRole("alert")).toContainText("unconfirmed");
  await f.getByText("Send message").click();
  await expect(f.getByLabel("Chat message")).toHaveValue("");
  if (!replay) throw Error("Expected a dropped acknowledgement");
  const second = await browser.newPage();
  await second.goto(base + "/support/demo");
  const duplicate = await second.request.post(base + "/v1/widget/chat", {
    data: replay,
  });
  expect((await duplicate.json()).ack).toBeTruthy();
  const resumed = await second.request.post(base + "/v1/widget/chat", {
    data: { action: "read", session: replay.session, after: 1 },
  });
  expect(
    (await resumed.json()).messages.map((m: { body: string }) => m.body),
  ).toEqual(["What next?"]);
  await staff.getByRole("link", { name: "Chat #1" }).click({ timeout: 12000 });
  await expect(staff.locator("article")).toHaveCount(2);
  await staff.locator("#replies textarea").fill("Here to help");
  await staff.getByText("Send reply").click();
  await expect(f.getByRole("log")).toContainText("Here to help", {
    timeout: 10000,
  });
  await f.getByText("End chat").click();
  await expect(f.getByText("Chat ended")).toBeVisible();
  expect((await db.query("SELECT * FROM messages")).rowCount).toBe(3);
});
