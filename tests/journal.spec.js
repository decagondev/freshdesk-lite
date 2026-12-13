import { test, expect } from "@playwright/test";
import { stories } from "../planning/load.js";
const home = new URL("../site/index.html", import.meta.url).href;
test("static journal works from disk with accurate scope at desktop and phone widths", async ({
  page,
  context,
}) => {
  const requests = [];
  page.on("request", (req) => {
    if (req.url().startsWith("http")) requests.push(req.url());
  });
  await context.setOffline(true);
  await page.goto(home);
  await expect(page.locator("h1")).toContainText("Building a helpdesk");
  const count = stories.filter(
    (s) => s.wave.startsWith("W") && s.id !== "F06",
  ).length;
  await expect(page.locator(".count")).toContainText(
    "of " + count + " stories",
  );
  await expect(page.locator("main:focus")).toHaveCount(0);
  await expect(page.locator("progress")).toHaveCount(6);
  await expect(page.locator(".repo")).toHaveAttribute(
    "href",
    "https://github.com/decagondev/freshdesk-lite",
  );
  for (const width of [1360, 375]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  expect(requests).toEqual([]);
});
test("plan links, dependency navigation, filters and immutable handover history", async ({
  page,
}) => {
  await page.goto(home + "#/plan");
  await expect(page.locator(".story")).toHaveCount(stories.length);
  await page
    .getByRole("combobox", { name: "Wave", exact: true })
    .selectOption("B0");
  await page
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("Done");
  await expect(page.locator(".story:visible")).toHaveCount(
    stories.filter((s) => s.wave === "B0").length,
  );
  await page
    .getByRole("combobox", { name: "Epic", exact: true })
    .selectOption("D");
  await expect(page.getByRole("status")).toContainText("No results");
  await page.getByText("Clear", { exact: true }).click();
  await expect(page.locator(".story:visible")).toHaveCount(stories.length);
  await page.goto(home + "#/plan/T01");
  await expect(page.locator(".linked")).toContainText("stable reference");
  await page.locator(".linked").getByRole("link", { name: "F03" }).click();
  await expect(page.locator(".linked")).toContainText("redacted logs");
  await page.goBack();
  await expect(page.locator(".linked")).toContainText("stable reference");
  await page.getByRole("navigation").getByText("Devlog").click();
  await page.locator("#find").fill("one-time sign-in");
  await expect(page.locator(".entry:visible")).toHaveCount(1);
  await page.locator(".entry:visible h2 a").click();
  await expect(page).toHaveURL(/devlog\/12$/);
  await expect(page.locator(".linked")).toContainText(
    "redacted request diagnostics",
  );
});
test("quality and risk views reflect tracked fixtures and the register", async ({
  page,
}) => {
  const { readFileSync } = await import("node:fs");
  const cases = JSON.parse(readFileSync("evals/thread.json", "utf8")).cases;
  const drafts = JSON.parse(readFileSync("evals/draft.json", "utf8"));
  const count = readFileSync("BUGS_AND_MITIGATIONS.md", "utf8").match(
    /^\| BUG-\d+/gm,
  ).length;
  await page.goto(home + "#/quality");
  await expect(page.locator("main")).toContainText(
    cases.length + " email cases",
  );
  await expect(page.locator("main")).toContainText(
    drafts.length + " reply cases",
  );
  await expect(page.locator("main")).toContainText("inbox placement");
  await expect(page.locator(".list details")).toHaveCount(6);
  await page.goto(home + "#/bugs/BUG-003");
  await expect(page.locator(".linked")).toContainText("429");
  await expect(page.locator('[data-kind="Defect"]')).toHaveCount(count);
  await page.getByRole("combobox", { name: "Category" }).selectOption("Risk");
  await expect(page.locator('[data-kind="Defect"]:visible')).toHaveCount(0);
  await expect(page.locator('[data-kind="Risk"]').first()).toBeVisible();
  await page.goto(home + "#/guide");
  await expect(page.locator("main")).toContainText("Maya cannot see");
  await expect(page.locator(".list details")).toHaveCount(9);
});
