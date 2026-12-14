import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { emailTicket } from "../service/email.ts";
test("review a filtered reply, replace a selection, edit then explicitly publish, missing names stay blocked", async (t) => {
  const { db, call, login, signIn, browser } = await journey(t);
  const agent = await login("agent");
  const header = () => ({ "idempotency-key": randomUUID() });
  const ticket = (
    await call(
      "POST",
      "/v1/me/tickets",
      await login(),
      { subject: "Order", body: "Question" },
      header(),
    )
  ).json();
  const url = "/v1/agent/snippets";
  const snippet = {
    action: "create",
    folder: "General",
    name: "Thanks",
    body: "Hi, {{requester}}! #{{number}} ({{number}}) — {{agent}}.",
    scope: "personal",
  };
  const saved = (await call("POST", url, agent, snippet, header())).json();
  const path = "/v1/agent/tickets/" + ticket.id + "/snippets/" + saved.id;
  for (const who of [await login("admin"), await login("agent", "south")])
    assert.equal((await call("GET", path, who)).statusCode, 404);
  await db.query(
    "UPDATE members SET name=$1 WHERE email='requester@north.example'",
    ["Jo $& O'Neil"],
  );
  const p = await browser.newPage();
  await signIn(p, "agent");
  await p.getByRole("link", { name: /Order/ }).click();
  const area = p.locator("#replies textarea");
  await area.fill("AxxZ");
  await area.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1, 3));
  const open = p.getByText("Use a saved reply");
  await open.click();
  const search = p.getByLabel("Search saved replies");
  const choice = p.getByLabel("Matching replies");
  await expect(choice.locator("option")).toHaveCount(2);
  await search.fill("absent");
  await expect(choice.locator("option")).toHaveCount(1);
  await search.fill("THAN");
  await search.press("Enter");
  await choice.selectOption(saved.id);
  const body = "Hi, Jo $& O'Neil! #1 (1) — Alex.";
  await expect(p.locator(".preview")).toHaveText(body);
  const add = p.getByText("Insert into reply");
  await add.click();
  await expect(area).toHaveValue("A" + body + "Z");
  await area.pressSequentially("!");
  await expect(area).toHaveValue("A" + body + "!Z");
  assert.equal((await db.query("SELECT * FROM messages")).rowCount, 1);
  await p.getByText("Send reply").click();
  await expect(p.locator("article").last()).toContainText("A" + body + "!Z");
  await emailTicket(db);
  await p.getByRole("link", { name: "Inbox", exact: true }).click();
  await p.getByRole("link", { name: /Invoice/ }).click();
  await open.click();
  await choice.selectOption(saved.id);
  await expect(p.locator(".preview")).toContainText("Missing requester name");
  await expect(add).toBeDisabled();
  await expect(area).toHaveValue("");
  assert.equal((await db.query("SELECT * FROM mail_outbox")).rowCount, 0);
});
