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
