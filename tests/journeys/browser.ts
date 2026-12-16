import { chromium, expect, type Page } from "@playwright/test";
import type { TestContext } from "node:test";
import type { CaseTools } from "../../app/server.ts";
import { staged } from "../service/session.ts";

export async function journey(
  t: TestContext,
  engine = chromium,
  cases: CaseTools = {},
  existing?: Awaited<ReturnType<typeof staged>>,
) {
  const browser = await engine.launch();
  t.after(() => browser.close());
  const service =
    existing ?? (await staged(t, undefined, undefined, undefined, cases));
  const base = await service.app.listen({ host: "127.0.0.1", port: 0 });
  async function signIn(
    page: Page,
    role = "requester",
    workspace = "north",
    email = role + "@" + workspace + ".example",
  ) {
    await page.goto(base);
    await page.getByLabel("Workspace", { exact: true }).fill(workspace);
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Request code" }).click();
    const field = page.getByLabel("Verification code");
    await expect(field).toBeVisible();
    const msg = service.mailbox.findLast(
      (m) => m.email === email && m.workspace === workspace,
    );
    if (!msg) throw Error("Missing synthetic sign-in delivery");
    await field.fill(msg.code);
    await field.press("Enter");
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible();
  }
  return { ...service, base, browser, signIn };
}
