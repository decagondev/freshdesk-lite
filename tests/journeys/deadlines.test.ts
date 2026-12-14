import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { files } from "../service/documents.ts";
import { enable, basePolicy } from "../service/targets.ts";
test("deadline history and saved inbox filters agree across browser zones and fail closed after disable", async (t) => {
  const s = await journey(t);
  const admin = await s.login("admin"),
    owner = await s.login();
  const { post } = files(s);
  await enable(s, admin);
  await post("/v1/me/tickets", owner, {
    subject: "Service visit",
    body: "Timing",
  });
  await s.db.query(
    "UPDATE service_intervals SET due_at=now()+interval '15 minutes' WHERE kind='first'",
  );
  const p = await s.browser.newPage({
    timezoneId: "Pacific/Auckland",
    viewport: { width: 380, height: 820 },
  });
  await s.signIn(p, "agent");
  const box = p.getByRole("combobox", { name: "Deadline", exact: true });
  await box.selectOption("due");
  await p.getByText("Personal views (0)").click();
  await p.getByLabel("View name").fill("Approaching targets");
  await p.getByText("Save current filters").click();
  await expect(
    p.getByRole("heading", { name: "Approaching targets" }),
  ).toBeVisible();
  await expect(box).toHaveValue("due");
  const bookmark = p.url();
  await p.locator(".deadline summary").click();
  await expect(p.locator(".deadline")).toContainText("Calendar v1");
  const date = (await p.locator(".deadline p").first().innerText()).match(
    /Due ([^\n]+ UTC)/,
  )?.[1];
  expect(date).toBeTruthy();
  await p.getByRole("link", { name: /Service visit/ }).click();
  await expect(p.locator("#service-clocks strong")).toContainText(date!);
  const west = await s.browser.newPage({ timezoneId: "America/Los_Angeles" });
  await s.signIn(west, "agent");
  await west.goto(bookmark);
  await west.locator(".deadline summary").click();
  await expect(west.locator(".deadline")).toContainText(date!);
  await post("/v1/admin/targets", admin, {
    calendar_revision: 1,
    policy: { ...basePolicy, enabled: false, revision: 1 },
  });
  await p.goto(bookmark);
  await expect(p.getByText(/Service deadlines are off/).first()).toBeVisible();
  await expect(p.locator(".ticket")).toHaveCount(0);
  await p.goto(s.base);
  await expect(p.getByRole("link", { name: /Service visit/ })).toBeVisible();
  await expect(box).toHaveCount(0);
  await expect(p.locator(".deadline")).toHaveCount(0);
});
