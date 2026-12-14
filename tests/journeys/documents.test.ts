import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { files } from "../service/documents.ts";

test("admin chooses accepted types and reviews held counts without disclosing files", async (t) => {
  const s = await journey(t);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 800 },
  });
  await s.signIn(page, "admin");
  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await expect(page.getByLabel("Screening mode")).toHaveValue("off");
  await page.getByLabel("Screening mode").selectOption("simulated");
  await page.getByLabel("Plain text").check();
  await page.getByText("Save document policy").click();
  await expect(page.getByRole("status")).toHaveText("Document policy updated.");
  await files(s).upload(
    await s.login(),
    "private.txt",
    Buffer.from("SIMULATED-REJECT"),
  );
  await page.getByText("Refresh counts").click();
  await expect(page.getByText("Rejected by simulator · 1")).toBeVisible();
  await expect(page.locator("#inbox")).not.toContainText("private.txt");
  await expect(page.getByLabel("Plain text")).toBeChecked();
  await expect(page.getByLabel("PNG")).not.toBeChecked();
});
