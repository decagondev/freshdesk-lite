import { test } from "node:test";
import { expect } from "@playwright/test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { journey } from "./browser.ts";
test("private and team replies have independent ownership, validation, versions and archive", async (t) => {
  const { browser, signIn, call, login } = await journey(t);
  const agent = await browser.newPage(),
    admin = await browser.newPage();
  for (const [p, role] of [
    [agent, "agent"],
    [admin, "admin"],
  ] as const) {
    await signIn(p, role);
    await p.getByText("Saved replies").click();
    if (role === "admin") await p.getByRole("combobox").selectOption("team");
    await p.getByLabel("Folder").fill("General");
    await p.getByLabel("Reply name").fill(role + " greeting");
    await p.getByLabel("Reply text").fill("Hello {{unknown}}");
    await p.getByText("Save reply").click();
    await expect(p.getByRole("alert")).toContainText("Use only");
    await p.getByLabel("Reply text").fill("Hi {{requester}} from " + role);
    await p.getByText("Save reply").click();
    await expect(p.locator(".eyebrow")).toContainText("v1");
  }
  await expect(admin.locator("aside")).not.toContainText("agent greeting");
  const url = "/v1/agent/snippets";
  const archive = async (who: string, id: string | null) =>
    (
      await call(
        "POST",
        url,
        who,
        { action: "archive", id, version: 1 },
        { "idempotency-key": randomUUID() },
      )
    ).statusCode;
  assert.equal(
    await archive(
      await login("admin"),
      new URL(agent.url()).searchParams.get("library"),
    ),
    404,
  );
  assert.equal(
    await archive(
      await login("agent"),
      new URL(admin.url()).searchParams.get("library"),
    ),
    404,
  );
  assert.deepEqual(
    (await call("GET", url, await login("admin", "south"))).json(),
    [],
  );
  assert.equal((await call("GET", url, await login())).statusCode, 403);
  await agent.getByLabel("Reply text").fill("Updated {{number}}");
  await agent.getByText("Save reply").click();
  await expect(agent.locator(".eyebrow")).toContainText("v2");
  await agent.getByText("Archive reply").click();
  await expect(agent.locator("aside")).not.toContainText("agent greeting");
  await agent.getByText("admin greeting").click();
  await expect(agent.getByLabel("Reply text")).toHaveValue(
    "Hi {{requester}} from admin",
  );
  await expect(agent.getByText("Save reply")).toHaveCount(0);
  await admin.getByText("Archive reply").click();
  await expect(admin.locator("aside")).toContainText("empty");
});
