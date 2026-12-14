import { createServer } from "node:http";
import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { publish } from "../service/articles.ts";
test("mobile widget supports keyboard dismissal, public search and verified offline intake without prior requests", async (t) => {
  const s = await journey(t);
  const { base, browser, login, mailbox, call } = s;
  await publish(
    s,
    await login("admin"),
    "Invoice downloads",
    "Use the billing tab.",
  );
  const user = await login();
  await call(
    "POST",
    "/v1/me/tickets",
    user,
    { subject: "Old request", body: "Private" },
    { "idempotency-key": "old" },
  );
  const p = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await p.goto(base + "/support/demo");
  const open = p.getByText("Get help");
  await open.press("Enter");
  const frame = p.frameLocator("iframe");
  const search = frame.getByLabel("Search articles");
  await search.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await search.fill("Invoice");
  await search.press("Enter");
  await expect(frame.getByText("Invoice downloads")).toBeVisible();
  await expect(frame.locator("body")).not.toContainText("Old request");
  expect(
    await frame
      .locator("body")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  expect(
    await p.locator("body").evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await frame.getByLabel("Email address").fill("requester@north.example");
  await frame.getByText("Send verification code").click();
  await expect(frame.getByLabel("Verification code")).toBeVisible();
  await frame.getByLabel("Verification code").fill(mailbox.at(-1)!.code);
  await frame.getByLabel("Subject").fill("New request");
  await frame.getByLabel("Message", { exact: true }).fill("Please follow up");
  await frame.getByText("Submit request").click();
  await expect(frame.getByText("Request #2 received")).toBeVisible();
  await p.getByText("Close support").click();
  await open.click();
  await expect(frame.getByLabel("Email address")).toHaveValue("");
  await expect(frame.locator("body")).not.toContainText("#2");
  expect(
    (await call("GET", "/v1/me/tickets", user)).json().tickets[0].subject,
  ).toBe("New request");
});
test("unlisted host gets a working portal fallback and no form", async (t) => {
  const { base, browser } = await journey(t);
  const page = await browser.newPage();
  const host = createServer((_req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(
      `<!DOCTYPE html><body><script src="${base}/assets/embed.js" data-workspace="north"></script>`,
    );
  });
  await new Promise<void>((resolve, reject) =>
    host.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  t.after(() => {
    host.close();
  });
  const address = host.address();
  if (!address || typeof address === "string") throw Error("missing host");
  await page.goto("http://127.0.0.1:" + address.port);
  const response = page.waitForResponse(
    (r) => r.url().includes("/support/widget?"),
    { timeout: 5000 },
  );
  await page.getByText("Get help").click({ timeout: 5000 });
  expect((await response).status()).toBe(403);
  await expect(page.getByText("Use portal instead")).toHaveAttribute(
    "href",
    base + "/",
  );
  await expect(page.frameLocator("iframe").locator("form")).toHaveCount(0);
});
