import { expect } from "@playwright/test";
import test from "node:test";
import { journey } from "./browser.ts";
import { syncDesk } from "../service/tracker-sync.ts";
test("staff review only the selected excerpt before sharing it with the local tracker", async (t) => {
  const s = await journey(t);
  const { agent, ticketPath, first } = await syncDesk(s);
  await s.call(
    "POST",
    ticketPath + "/notes",
    agent,
    { body: "Private context" },
    { "if-match": '"1"', "idempotency-key": "note" },
  );
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "agent");
  await page.goto(s.base + "/?ticket=" + first.id);
  await page.getByLabel("Comment to review").selectOption("0");
  await page.getByLabel("Edited excerpt").fill("Update pending");
  await page.getByText("Preview excerpt").click();
  await expect(page.getByText("Confirm excerpt")).toBeVisible();
  expect((await s.db.query("SELECT * FROM tracker_events")).rowCount).toBe(0);
  await page.getByLabel("Edited excerpt").fill("Reproduction ready");
  await expect(page.getByText("Confirm excerpt")).toBeHidden();
  await page.getByText("Preview excerpt").click();
  await page.getByText("Confirm excerpt").click();
  await expect(
    page.getByText("No comments available to review."),
  ).toBeVisible();
  expect(
    (await s.db.query("SELECT origin,comment FROM tracker_events")).rows,
  ).toEqual([{ origin: "desk", comment: "Reproduction ready" }]);
  await page.getByRole("button", { name: "Pause sync" }).click();
  await expect(page.getByRole("button", { name: "Enable sync" })).toBeVisible();
});
