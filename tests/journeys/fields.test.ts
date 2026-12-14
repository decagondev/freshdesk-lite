import { test } from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
test("Publish and rename a choice on the selected form", async (t) => {
  const { call, login, browser, signIn } = await journey(t);
  await call(
    "POST",
    "/v1/admin/forms",
    await login("admin"),
    {
      action: "create",
      version: 0,
      form: {
        name: "Product",
        layout: "subject-first",
        instructions: "",
        position: 1,
      },
    },
    { "idempotency-key": "type" },
  );
  const p = await browser.newPage();
  await signIn(p, "admin");
  await p.getByRole("link", { name: "Workflows" }).click();
  const group = p.getByText("Fields for Product");
  await group.click();
  await p.getByText("Add field").click();
  const add = p.locator('[id^="field-new-"]');
  await add.getByLabel("Field label").fill("Colour");
  await add.getByLabel("Field visibility").selectOption("public");
  await add.getByLabel("Field kind").selectOption("choice");
  await add.getByLabel("Choices").fill("blue = Blue\ngreen = Green");
  await Promise.all([
    p.waitForEvent("load"),
    add.getByText("Publish field").click(),
  ]);
  await group.click();
  await p.getByText("10 · Colour · public").click();
  const edit = p.locator('details[open] > form[id^="field-"]');
  await edit.getByLabel("Choices").fill("blue = Ocean\ngreen = Green");
  await Promise.all([
    p.waitForEvent("load"),
    edit.getByText("Publish field").click(),
  ]);
  await group.click();
  await p.getByText("10 · Colour · public").click();
  await expect(edit.getByLabel("Choices")).toHaveValue(
    "blue = Ocean\ngreen = Green",
  );
  await p.getByText("Add field").click();
  await add.getByLabel("Field label").fill("Shade");
  await add.getByLabel("Field kind").selectOption("choice");
  await add.getByLabel("Depends on").selectOption({ label: "Colour" });
  await expect(add.getByText(/Parent keys/)).toContainText("blue, green");
  await add.getByLabel("Choices").fill("blue/deep = Deep\n!green/mint = Mint");
  await Promise.all([
    p.waitForEvent("load"),
    add.getByText("Publish field").click(),
  ]);
  await group.click();
  await p.getByText("10 · Shade · staff").click();
  await expect(edit.getByLabel("Choices")).toHaveValue(
    "blue/deep = Deep\n!green/mint = Mint",
  );
});
