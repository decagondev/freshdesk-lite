import test from "node:test";
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";

test("scoped search uses literal text and exact references, and preserves history", async (t) => {
  const { browser, signIn, login, call, records } = await journey(t);
  const subject = `Billing 50%_ & "pay" <tom's>`;
  for (const workspace of ["north", "south"]) {
    const cookie = await login("requester", workspace);
    for (const [n, s] of [
      workspace === "north" ? subject : "South billing",
      "Billing 50XX receipt 1",
    ].entries()) {
      await call(
        "POST",
        "/v1/me/tickets",
        cookie,
        { subject: s, body: "Hello" },
        { "idempotency-key": "s" + n },
      );
    }
  }
  const p = await browser.newPage();
  await signIn(p, "agent");
  const search = p.getByRole("searchbox");
  const rows = p.locator(".ticket strong");
  await search.fill("#1");
  await search.press("Enter");
  await expect(rows).toHaveText(["#1 · " + subject]);
  await search.fill(subject.toLowerCase());
  await p.getByRole("combobox", { name: "Status" }).selectOption("open");
  await search.press("Enter");
  await expect(search).toHaveValue(subject.toLowerCase());
  await p.getByRole("link", { name: "Unassigned 1" }).click();
  await expect(rows).toHaveText(["#1 · " + subject]);
  const previous = p.url();
  await rows.getByRole("link").click();
  await expect(p.getByRole("heading", { level: 1 })).toHaveText(subject);
  await p.goBack();
  await expect(p).toHaveURL(previous);
  await expect(search).toHaveValue(subject.toLowerCase());
  await expect(p.getByRole("combobox", { name: "Status" })).toHaveValue("open");
  await search.fill("%_");
  await search.press("Enter");
  await expect(rows).toHaveText(["#1 · " + subject]);
  await p.getByRole("combobox", { name: "Priority" }).selectOption("urgent");
  await search.press("Enter");
  await p.getByRole("link", { name: "Reset filters" }).click();
  await expect(rows).toHaveCount(2);
  await expect(search).toHaveValue("");
  assert.doesNotMatch(JSON.stringify(records), /billing|%25|tom's/i);
});
