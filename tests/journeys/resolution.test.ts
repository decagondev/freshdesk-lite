import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { files } from "../service/documents.ts";
import { enable } from "../service/targets.ts";
test("an administrator can pause resolution on Pending and agents can explain a resumed clock", async (t) => {
  const s = await journey(t);
  const admin = await s.login("admin");
  await enable(s, admin);
  const p = await s.browser.newPage();
  await s.signIn(p, "admin");
  await p.goto(s.base + "/?targets");
  await p.getByLabel("Pending", { exact: true }).check();
  await p.getByText("Preview selection").click();
  await p.getByText("Publish targets").click();
  await expect(p.locator("#target-feedback")).toContainText("Revision 2");
  const { id } = (
    await files(s).post("/v1/me/tickets", await s.login(), {
      subject: "Parts",
      body: "Replacement",
    })
  ).json();
  const agent = await s.browser.newPage({
    viewport: { width: 380, height: 800 },
  });
  await s.signIn(agent, "agent");
  await agent.goto(s.base + "/?ticket=" + id);
  const panel = agent.locator("#resolution-clocks");
  const set = async (status: string) => {
    await agent
      .getByRole("combobox", { name: "Status", exact: true })
      .selectOption(status);
    await agent.getByText("Save changes").click();
  };
  await expect(panel.locator("strong")).toContainText("Resolution · due");
  await set("pending");
  await expect(panel.locator("strong")).toHaveText("Resolution · paused");
  await expect(agent.locator("#service-clocks strong")).toContainText(
    "First reply · due",
  );
  await set("open");
  await expect(panel.locator("strong")).toContainText("Resolution · due");
  await panel.getByText("Resolution history (1)").click();
  await expect(panel).toContainText("pending");
  await expect(panel).toContainText("outside hours");
  await expect(panel.locator("li")).toHaveCount(3);
});
