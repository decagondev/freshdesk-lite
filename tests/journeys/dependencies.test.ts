import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { tree } from "../service/tree-fixture.ts";
test("Changing a parent on mobile and in the desk clears descendants, including after a stale revision", async (t) => {
  const s = await journey(t);
  const { third, area, type_id, config, publish } = await tree(s);
  const portal = await s.browser.newPage({
    viewport: { width: 375, height: 800 },
  });
  await s.signIn(portal);
  await portal.getByLabel("Subject").fill("Paper sizes");
  await portal.getByLabel("Message").fill("Question");
  const product = portal.getByLabel("Product"),
    module = portal.getByLabel("Module"),
    leaf = portal.getByLabel("Area");
  await expect(module).toBeDisabled();
  await product.selectOption("desk");
  await module.selectOption("editor");
  await leaf.selectOption("print");
  await product.selectOption("mobile");
  await expect(module).toHaveValue("");
  await expect(leaf).toBeDisabled();
  await module.selectOption("map");
  await leaf.selectOption("layers");
  await publish("fields", {
    id: third.id,
    field: {
      ...area,
      options: area.options.map((o) => ({ ...o, retired: o.key === "layers" })),
    },
    type_id,
    version: config.version,
  });
  await portal.locator("#intake button").last().click();
  await expect(portal.getByRole("alert")).toContainText("form changed");
  await expect(module).toHaveValue("map");
  await expect(leaf).toHaveValue("");
  await product.selectOption("desk");
  await module.selectOption("editor");
  await leaf.selectOption("print");
  await portal.locator("#intake button").last().click();
  await expect(portal.getByText("View request")).toBeVisible();
  const agent = await s.browser.newPage();
  await s.signIn(agent, "agent");
  await agent.getByRole("link", { name: /Paper sizes/ }).click();
  await expect(agent.getByLabel("Area")).toHaveValue("print");
  await agent.getByLabel("Product").selectOption("mobile");
  await expect(agent.getByLabel("Module")).toHaveValue("");
  await expect(agent.getByLabel("Area")).toBeDisabled();
  await agent.getByText("Save changes").click();
  await expect(agent.locator("#feedback")).toHaveText("Changes saved.");
  await agent.getByText("Answer history (6)").click();
  await expect(agent.getByText(/Area from print to empty/)).toBeVisible();
});
