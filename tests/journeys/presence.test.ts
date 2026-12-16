import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { files } from "../service/documents.ts";
test("two staff tabs reconnect with no draft text and a stale edit still fails during a presence outage", async (t) => {
  const s = await journey(t);
  const { post } = files(s);
  const ticket = (
    await post("/v1/me/tickets", await s.login(), {
      subject: "Question",
      body: "Hello",
    })
  ).json().id;
  const a = await s.browser.newPage(),
    b = await s.browser.newPage();
  await s.signIn(a, "admin");
  await s.signIn(b, "agent");
  await a.goto(s.base + "/?connectors");
  await a.getByText("Enable collision hints").click();
  await expect(a.getByText("Disable collision hints")).toBeVisible();
  const url = s.base + "/?ticket=" + ticket;
  const sent: string[] = [];
  b.on("request", (req) => {
    if (req.url().endsWith("/presence")) sent.push(req.postData() ?? "");
  });
  await a.clock.install();
  await b.goto(url);
  await expect(b.locator("#collision")).toBeAttached();
  await a.goto(url);
  const hint = a.locator("#collision");
  await expect(hint).toContainText("Alex is viewing", { timeout: 10000 });
  const draft = b.locator("#replies textarea");
  const composing = b.waitForResponse(
    (r) =>
      r.url().endsWith("/presence") &&
      r.request().postDataJSON().state === "composing",
  );
  await draft.fill("Marker only on agent tab");
  await composing;
  await a.clock.fastForward(5100);
  await expect(hint).toContainText("Alex is composing");
  expect(sent.join("")).not.toContain("Marker");
  expect(await a.locator("body").textContent()).not.toContain("Marker");
  await b.context().setOffline(true);
  await expect(b.locator("#collision")).toContainText("offline");
  await b.context().setOffline(false);
  await expect(b.locator("#collision")).toContainText("Robin");
  await b.route("**/presence", (r) => r.abort());
  await draft.fill("");
  await expect(b.locator("#collision")).toContainText("unavailable", {
    timeout: 9000,
  });
  await draft.fill("Keep this edit");
  await a.locator('[name="priority"]').selectOption("high");
  await a.getByRole("button", { name: "Save changes" }).click();
  await expect(a.locator("#feedback")).toContainText("Changes saved");
  await b.getByRole("button", { name: "Send reply" }).click();
  await expect(b.locator("#feedback")).toContainText("This ticket changed");
  await expect(draft).toHaveValue("Keep this edit");
  expect((await s.db.query("SELECT * FROM messages")).rowCount).toBe(1);
});
