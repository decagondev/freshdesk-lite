import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { files } from "../service/documents.ts";
import { enable } from "../service/targets.ts";
test("the staff clock waits through a private note and restarts only after a public answer and new question", async (t) => {
  const s = await journey(t);
  await enable(s, await s.login("admin"));
  const owner = await s.login();
  const { post } = files(s);
  const { id } = (
    await post("/v1/me/tickets", owner, {
      subject: "Billing query",
      body: "Hello",
    })
  ).json();
  const p = await s.browser.newPage({ viewport: { width: 380, height: 810 } });
  await s.signIn(p, "agent");
  await p.getByRole("link", { name: /Billing query/ }).click();
  const clock = p.locator("#service-clocks");
  await expect(clock.locator("strong")).toContainText("First reply · due");
  const first = await clock.locator("strong").innerText();
  await p.getByRole("button", { name: "Private note", exact: true }).click();
  await p.locator("#notes textarea").fill("Checking");
  await p.getByText("Add private note").click();
  await expect(p.locator("#feedback")).toHaveText("Private note added.");
  await expect(clock.locator("strong")).toHaveText(first);
  await p.getByRole("button", { name: "Public reply" }).click();
  await p.locator("#replies textarea").fill("Answered");
  await p.getByText("Send reply").click();
  await expect(p.locator("#feedback")).toHaveText("Reply posted.");
  await expect(clock.locator("strong")).toHaveCount(0);
  await clock.getByText("Reply history (1)").click();
  await expect(clock).toContainText("First reply · met");
  await post("/v1/me/tickets/" + id + "/replies", owner, {
    body: "Second question",
  });
  await p.reload();
  await expect(clock.locator("strong")).toContainText("Next reply · due");
  await expect(clock).toContainText("Reply history (2)");
});
