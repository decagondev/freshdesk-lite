import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { files } from "../service/documents.ts";

test("admin chooses accepted types and reviews held counts without disclosing files", async (t) => {
  const s = await journey(t);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 800 },
  });
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await expect(page.getByLabel("Screening mode")).toHaveValue("off");
  await page.getByLabel("Screening mode").selectOption("simulated");
  await page.getByLabel("Plain text").check();
  await page.getByText("Save document policy").click();
  await expect(page.getByRole("status")).toHaveText("Document policy updated.");
  await files(s).upload(
    await s.login(),
    "private.txt",
    Buffer.from("SIMULATED-REJECT"),
  );
  await page.getByText("Refresh counts").click();
  await expect(page.getByText("Rejected by simulator · 1")).toBeVisible();
  await expect(page.locator("#inbox")).not.toContainText("private.txt");
  await expect(page.getByLabel("Plain text")).toBeChecked();
  await expect(page.getByLabel("PNG")).not.toBeChecked();
});
test("requester submits multiple files and downloads a reply while a private attachment stays internal", async (t) => {
  const s = await journey(t);
  await files(s).configure(await s.login("admin"));
  const customer = await s.browser.newPage({
    viewport: { width: 380, height: 800 },
  });
  const agent = await s.browser.newPage();
  const file = (name: string) => ({
    name: name + ".txt",
    mimeType: "text/plain",
    buffer: Buffer.from(name),
  });
  await s.signIn(customer);
  await customer.getByLabel("Subject").fill("Document exchange");
  await customer
    .getByLabel("Message", { exact: true })
    .fill("See my documents");
  await customer
    .locator("#intake [data-files]")
    .setInputFiles([file("invoice"), file("schedule")]);
  await customer.getByText("Submit request").click();
  await customer.getByText("View request").click();
  await expect(customer.getByText("Download invoice.txt")).toBeVisible();
  await s.signIn(agent, "agent");
  await agent.getByRole("link", { name: /Document exchange/ }).click();
  await expect(agent.getByText("Download schedule.txt")).toBeVisible();
  await agent
    .getByRole("button", { name: "Private note", exact: true })
    .click();
  await agent.locator("#notes textarea").fill("Internal");
  await agent.locator("#notes [data-files]").setInputFiles(file("internal"));
  await agent.getByText("Add private note").click();
  await expect(agent.getByText("Download internal.txt")).toBeVisible();
  await agent.getByRole("button", { name: "Public reply" }).click();
  await agent.locator("#replies textarea").fill("Returning statement");
  await agent.locator("#replies [data-files]").setInputFiles(file("statement"));
  await agent.getByText("Send reply").click();
  await expect(agent.getByText("Download statement.txt")).toBeVisible();
  await customer.reload();
  const ready = customer.waitForEvent("download", { timeout: 6000 });
  await customer.getByText("Download statement.txt").click();
  const downloaded = await ready;
  expect(downloaded.suggestedFilename()).toBe("statement.txt");
  expect(await downloaded.failure()).toBeNull();
  await expect(customer.locator("#history")).not.toContainText("internal.txt");
});
test("an email attachment alone triggers review, and replacing it needs confirmation again", async (t) => {
  const s = await journey(t);
  await files(s).configure(await s.login("admin"));
  const { emailTicket } = await import("../service/email.ts");
  await emailTicket(s.db);
  const page = await s.browser.newPage();
  await s.signIn(page, "agent");
  await page.getByRole("link", { name: /Invoice/ }).click();
  await page.locator("#replies textarea").fill("Statement");
  const pick = (name: string) =>
    page
      .locator("#replies [data-files]")
      .setInputFiles({
        name,
        mimeType: "text/plain",
        buffer: Buffer.from(name),
      });
  await pick("first.txt");
  await page.getByText("Review recipients").click();
  await expect(page.locator("#audience")).toContainText("first.txt");
  await pick("second.txt");
  await expect(page.locator("#audience")).toBeEmpty();
  await page.getByText("Review recipients").click();
  await expect(page.locator("#audience")).toContainText("second.txt");
  await page.getByText("Confirm and send").click();
  await expect(page.getByText("Download second.txt")).toBeVisible();
  await expect(page.locator(".message")).toHaveCount(2);
});
