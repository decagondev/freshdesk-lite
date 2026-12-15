import test from "node:test";
import { expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { journey } from "./browser.ts";
import { integration } from "../service/client.ts";
import { outcomeDesk } from "../service/outcome-fixture.ts";
test("an administrator downloads the same aggregate volume and averages shown in the browser and service API", async (t) => {
  const s = await journey(t);
  const { filters, admin } = await outcomeDesk(s);
  const { issue, request } = integration(s);
  const client = await issue(admin, ["reports"]);
  const data = (await request(client.credential, "reports?" + filters)).json();
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "admin");
  await page.goto(s.base + "/?reports&" + filters);
  await expect(page.locator("#workload")).toContainText(
    data.rows[0].volume + " new",
  );
  await expect(page.locator("#outcomes")).toContainText(
    data.measures.elapsed.first_minutes + " min across",
  );
  await page.getByText("Download aggregate CSV").click();
  const wait = page.waitForEvent("download");
  await page.getByText("Download page 1").click();
  const file = await wait;
  expect(file.suggestedFilename()).toBe("workload-1.csv");
  const body = await readFile(await file.path(), "utf8");
  expect(body).toContain('"All requests","4","2","2","3","80"');
  expect(body).not.toContain("Private observation");
});
