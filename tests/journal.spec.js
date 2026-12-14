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
    (s) => /^W[0-5]$/.test(s.wave) && s.id !== "F06",
  ).length;
  await expect(page.locator(".count")).toContainText(
    "of " + count + " stories",
  );
  await expect(page.locator("main:focus")).toHaveCount(0);
  expect(count).toBe(38);
  await expect(page.locator(".meter:not(.future) progress")).toHaveCount(6);
  await expect(page.locator(".later-count")).toContainText("of 66 stories");
  await expect(page.locator(".future progress")).toHaveCount(3);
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
  await expect(page.locator(".list details")).toHaveCount(9);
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
test("seven offline views, persistent theme and keyboard picture viewer", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const faults = [];
  page.on("pageerror", (e) => faults.push(e.message));
  await page.goto(home);
  const theme = page.locator("#theme");
  await theme.click();
  const mode = await theme.getAttribute("aria-pressed");
  await page.reload();
  await expect(theme).toHaveAttribute("aria-pressed", mode);
  const links = page.getByRole("navigation").getByRole("link");
  await expect(links).toHaveCount(7);
  for (const width of [360, 1024, 1380]) {
    await page.setViewportSize({ width, height: 830 });
    for (let i = 0; i < 7; i++) {
      await links.nth(i).click();
      await expect(links.nth(i)).toHaveAttribute("aria-current", "page");
      await expect(page.locator("h1")).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
  await page.getByRole("link", { name: "Gallery", exact: true }).click();
  for (const img of await page.locator(".shots img").all())
    await img.evaluate((el) => el.decode());
  await page.locator(".skip").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await expect(page).toHaveURL(/gallery$/);
  const first = page.getByRole("button", { name: /Enlarge Ask/ });
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#shotTitle")).toContainText("Pick up");
  await page.keyboard.press("Escape");
  await expect(first).toBeFocused();
  expect(faults).toEqual([]);
});
test("each post-MVP wave opens independently with the correct issues and parents", async ({
  page,
}) => {
  for (const width of [375, 1360]) {
    await page.setViewportSize({ width, height: 820 });
    for (const [wave, expected] of [
      ["W6", 18],
      ["W7", 23],
      ["W8", 25],
    ]) {
      await page.goto(home);
      await page.locator('.future a[href="#/plan/' + wave + '"]').click();
      await expect(
        page.getByRole("combobox", { name: "Wave", exact: true }),
      ).toHaveValue(wave);
      await expect(page.locator(".story:visible")).toHaveCount(expected);
      const first = page.locator(".story:visible").first();
      await first.locator("summary").click();
      await expect(first.getByText(/^Issue #/)).toHaveAttribute(
        "href",
        /issues\/\d+$/,
      );
      await expect(first.getByText(/^Epic #/)).toHaveAttribute(
        "href",
        /issues\/\d+$/,
      );
      expect(
        await page.evaluate(() => document.body.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
});
