import { test, expect } from "@playwright/test";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { preview, feed } from "../ops/preview.js";
const original = JSON.parse(
  readFileSync("site/content.js", "utf8")
    .trim()
    .slice("window.JOURNAL = ".length, -1),
);

test("reader keeps route, position, focus and filters through two refreshes and an outage", async ({
  page,
}) => {
  let status = "Open",
    down = false;
  const server = preview(
    feed(async () => {
      if (down) throw Error("simulated service failure");
      const copy = structuredClone(original);
      const ticket = copy.stories.find((s) => s.id === "T01");
      ticket.status = status;
      return copy;
    }, 0),
  ).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port + "/";
    await page.clock.install();
    await page.goto(url + "#/plan");
    await expect(page.locator("#live")).toHaveText("Live");
    const story = page.locator('[data-key="T01"]');
    await page.locator("[name=wave]").selectOption("W1");
    await page.locator("#find").fill("ticket");
    await story.locator("summary").click();
    await page.locator("#find").focus();
    await page.evaluate(() => window.scrollBy(0, 160));
    const y = await page.evaluate(() => scrollY);
    expect(y).toBeGreaterThan(0);
    async function tick() {
      const response = page.waitForResponse((r) =>
        r.url().endsWith("live.json"),
      );
      await page.clock.fastForward(11000);
      return response;
    }
    status = "In Progress";
    await tick();
    await expect(story).toHaveAttribute("data-state", "In Progress");
    await expect(story).toHaveAttribute("open", "");
    expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(4);
    down = true;
    expect((await tick()).status()).toBe(503);
    await expect(page.locator("#live")).toHaveText("Retrying");
    await expect(story).toHaveAttribute("data-state", "In Progress");
    down = false;
    status = "Done";
    await tick();
    await expect(story).toHaveAttribute("data-state", "Done");
    await expect(page.locator("#live")).toHaveText("Live");
    await expect(page.locator("#find")).toBeFocused();
    await expect(page.locator("#find")).toHaveValue("ticket");
    await expect(page.locator("[name=wave]")).toHaveValue("W1");
    await expect(page).toHaveURL(url + "#/plan");
    expect((await tick()).status()).toBe(304);
    await page.setViewportSize({ width: 375, height: 740 });
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(375);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
