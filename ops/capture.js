import { mkdir } from "node:fs/promises";
import { once } from "node:events";
import { chromium, expect } from "@playwright/test";
import { server } from "../lab/server.js";

await mkdir("site/screens", { recursive: true });
const browser = await chromium.launch();
const lab = server().listen(0, "127.0.0.1");
try {
  await once(lab, "listening");
  const base = "http://127.0.0.1:" + lab.address().port;
  const page = await browser.newPage({
    viewport: { width: 1280, height: 840 },
  });
  const save = async (id) =>
    page.screenshot({ path: "site/screens/" + id + ".png", fullPage: true });
  const role = async (actor) => {
    await page.getByLabel("View as").selectOption(actor);
    await expect(page.getByLabel("View as")).toBeEnabled();
  };
  await page.goto(base);
  const title = "Invoice for the annual plan";
  const note = "Check whether the account owner needs a PDF copy.";
  await page.getByText("Find your invoice").click();
  await page.getByLabel("Subject").fill(title);
  await page
    .getByLabel("Message")
    .fill("Where can I download the invoice for our annual plan?");
  await save("request");
  await page.getByText("Submit request").click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await role("agent");
  await page.getByLabel("Queue").selectOption("Unassigned");
  await save("queue");
  await page.getByText("Claim", { exact: true }).click();
  await expect(page.getByLabel("Queue")).toHaveValue("Mine");
  await page.getByText("Add private note").click();
  await page.getByLabel("Staff only").fill(note);
  await page.getByText("Save note").click();
  await expect(page.locator("article.private")).toContainText(note);
  await page.getByText("Insert greeting").click();
  await page.getByText("Suggest from articles").click();
  await expect(page.locator("output")).toContainText("Open Billing");
  await save("review");
  await page.getByText("Insert draft").click();
  await page.getByText("Send reply").click();
  await expect(page.locator("article")).toHaveCount(3);
  await page.getByText("Resolve", { exact: true }).click();
  await expect(page.locator(".sub")).toContainText("resolved");
  await role("maya");
  await page
    .getByRole("button", { name: /Invoice for the annual plan/ })
    .click();
  await expect(page.locator("article")).toHaveCount(2);
  await expect(page.locator("main")).not.toContainText(note);
  await expect(page.locator("article").last()).toContainText("Open Billing");
  await save("answer");
} finally {
  await browser.close();
  lab.close();
}
