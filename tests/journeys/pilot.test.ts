import test from "node:test";
import assert from "node:assert/strict";
import { chromium, firefox, webkit, expect, type Page } from "@playwright/test";
import { journey } from "./browser.ts";

for (const engine of process.env.PORTAL_MATRIX === "1"
  ? [chromium, firefox, webkit]
  : [chromium]) {
  test(
    engine.name() +
      " · complete portal pilot with three staff and one customer",
    async (t) => {
      const { signIn, browser } = await journey(t, engine);
      t.diagnostic(engine.name() + " " + browser.version());
      const pages = await Promise.all(
        [375, 390, 1210, 1000].map((width) =>
          browser.newPage({ viewport: { width, height: 800 } }),
        ),
      );
      const [customer, agent, admin, other] = pages;
      for (const p of pages) p.setDefaultTimeout(8500);
      await signIn(customer);
      const title = customer.getByLabel("Subject");
      const body = customer.getByLabel("Message");
      await title.fill("  ");
      await body.fill("Question for support");
      await title.press("Enter");
      await expect(title).toBeFocused();
      await expect(title).toHaveAccessibleDescription(/subject/);
      await expect(title).toHaveAttribute("aria-invalid", "true");
      await expect(customer.getByRole("alert")).toContainText("subject");
      await title.fill("New statement");
      await title.press("Enter");
      await expect(
        customer.getByRole("heading", { name: "Request received" }),
      ).toBeFocused();
      await customer.getByText("View request").press("Enter");
      await expect(customer.locator("article")).toHaveCount(1);
      for (const [page, role, workspace] of [
        [agent, "agent", "north"],
        [admin, "admin", "north"],
        [other, "agent", "south"],
      ] as const)
        await signIn(page, role, workspace);
      await expect(other.getByText(/No tickets match/)).toBeVisible();
      const claim = (p: Page) => p.getByRole("button", { name: "Claim #1" });
      await expect(claim(admin)).toBeVisible();
      await claim(agent).press("Enter");
      await expect(agent.locator("#feedback")).toContainText("You claimed");
      await claim(admin).click();
      await expect(admin.locator("#feedback")).toContainText("changed");
      await agent.getByRole("link", { name: /New statement/ }).press("Enter");
      await expect(agent.locator(".properties")).toContainText("Maya");
      await other.goto(agent.url());
      await expect(other.getByRole("alert")).toContainText("Not found");
      await agent
        .getByRole("combobox", { name: "Assignee" })
        .selectOption({ label: "Robin" });
      await agent.getByText("Save changes").click();
      await expect(agent.locator("#feedback")).toHaveText("Changes saved.");
      await admin.getByRole("link", { name: /New statement/ }).click();
      await expect(
        admin.locator("select[name=assignee_id] option:checked"),
      ).toHaveText("Robin");
      await admin
        .getByRole("button", { name: "Private note", exact: true })
        .click();
      await admin.getByLabel(/Staff only/).fill("INTERNAL ONLY");
      await admin.getByText("Add private note").click();
      await expect(admin.locator(".note")).toContainText("INTERNAL ONLY");
      await admin.getByText("Public reply").click();
      const reply = admin.getByLabel(/Reply to requester/);
      await expect(reply).toHaveValue("");
      await reply.fill("Check your statements page.");
      await admin.getByText("Send reply").click();
      await expect(admin.locator("#feedback")).toHaveText("Reply posted.");
      async function setState(state: string) {
        await admin
          .getByRole("combobox", { name: "Status" })
          .selectOption(state);
        await admin.getByText("Save changes").click();
        await expect(admin.locator(".state")).toHaveText(state);
      }
      await setState("resolved");
      await customer.reload();
      await expect(customer.locator("article p")).toHaveText([
        "Question for support",
        "Check your statements page.",
      ]);
      await expect(customer.locator(".state")).toHaveText("resolved");
      await customer.getByLabel("Your reply").fill("One more question");
      await customer.getByText("Send reply").click();
      await expect(customer.locator(".state")).toHaveText("open");
      await admin.reload();
      await expect(admin.locator(".state")).toHaveText("open");
      await setState("resolved");
      await setState("closed");
      await customer.reload();
      await customer.getByLabel("Follow-up message").fill("After closure");
      await customer.getByText("Open follow-up").click();
      await expect(customer.getByText("Request #2")).toBeVisible();
      await expect(customer.locator("article p")).toHaveText(["After closure"]);
      await customer.getByText("your previous request").click();
      await expect(customer.locator(".state")).toHaveText("closed");
      await expect(customer.locator("main")).not.toContainText("INTERNAL ONLY");
      for (const p of pages)
        assert.ok(
          await p.evaluate(() => document.body.scrollWidth <= innerWidth),
          p.url(),
        );
    },
  );
}
