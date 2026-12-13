import { test, expect } from "@playwright/test";

async function open(page, actor = "maya") {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "My requests" }),
  ).toBeVisible();
  if (actor !== "maya") {
    await page.getByLabel("View as").selectOption(actor);
    await expect(page.getByLabel("View as")).toBeEnabled();
  }
}
async function submit(page, subject, body) {
  await page.getByLabel("Subject").fill(subject);
  await page.getByLabel("Message").fill(body);
  await page.getByText("Submit request").click();
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
}
test("portal → inbox → private note → draft review → reply → resolve → reopen", async ({
  page,
  browser,
}) => {
  const agent = await browser.newPage();
  await open(page);
  await page.getByText("Find your invoice").click();
  await expect(page.getByText(/Open Billing/)).toBeVisible();
  await submit(page, "My bill", "I need an invoice");
  await open(agent, "agent");
  await agent.getByLabel("Queue").selectOption("Unassigned");
  await agent.getByRole("button", { name: /My bill/ }).click();
  await agent.getByText("Claim", { exact: true }).click();
  await expect(agent.getByLabel("Queue")).toHaveValue("Mine");
  await agent.getByText("Add private note").click();
  await agent.getByLabel("Staff only").fill("STAFF_ONLY");
  await agent.getByText("Save note").click();
  await expect(agent.locator("article.private")).toContainText("STAFF_ONLY");
  await expect(agent.getByLabel("Public reply")).toHaveValue("");
  await agent.getByText("Insert greeting").click();
  await agent.getByText("Suggest from articles").click();
  await agent.getByText("Insert draft").click();
  await expect(agent.getByLabel("Public reply")).toHaveValue(
    /Maya.*Open Billing/,
  );
  await expect(agent.locator("article")).toHaveCount(2);
  await agent.getByText("Send reply").click();
  await expect(agent.locator("article")).toHaveCount(3);
  await agent.getByText("Resolve", { exact: true }).click();
  await expect(agent.locator(".sub")).toContainText("resolved");
  await page.getByText("Refresh").click();
  await expect(page.locator("article").last()).toContainText("Open Billing");
  await expect(page.locator("body")).not.toContainText("STAFF_ONLY");
  await page.getByLabel("Public reply").fill("I still need help");
  await page.getByText("Send reply").click();
  await expect(page.locator(".sub")).toContainText("open");
  await agent.getByText("Refresh").click();
  await expect(agent.locator("article").last()).toContainText(
    "I still need help",
  );
  await agent.close();
});
test("narrow screen, literal text, requester isolation and abstention", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await open(page, "sam");
  await submit(page, "Callback", "<b>Can you phone me?</b>");
  await expect(page.locator("article")).toContainText("<b>");
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.getByLabel("View as").selectOption("maya");
  await expect(page.getByLabel("View as")).toBeEnabled();
  await expect(page.locator("body")).not.toContainText("Callback");
  await page.getByLabel("View as").selectOption("agent");
  await page.getByRole("button", { name: /Callback/ }).click();
  await page.getByText("Suggest from articles").click();
  await expect(page.locator("output")).toContainText("manually");
  await expect(page.getByLabel("Public reply")).toHaveValue("");
});
