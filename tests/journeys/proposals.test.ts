import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { files } from "../service/documents.ts";
import { integration } from "../service/client.ts";
test("staff review service text and original recipient on mobile without losing their own draft", async (t) => {
  const s = await journey(t);
  const { issue, request } = integration(s);
  const owner = await s.login();
  const { id } = (
    await files(s).post("/v1/me/tickets", owner, {
      subject: "Question",
      body: "Invoice",
    })
  ).json();
  const client = await issue(await s.login("admin"), ["reply"]);
  const body = "Your statement is available.";
  const draft = await request(
    client.credential,
    "tickets/" + id + "/proposals",
    "north",
    { body },
    { "if-match": '"1"', "idempotency-key": "propose" },
  );
  expect(draft.statusCode).toBe(202);
  const portal = async () =>
    (await s.call("GET", "/v1/me/tickets/" + id, owner)).body;
  expect(await portal()).not.toContain(body);
  const page = await s.browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  await s.signIn(page, "agent");
  await page.getByRole("link", { name: /Question/ }).click();
  await page.getByLabel("Reply to").fill("My separate draft");
  await page.getByText("Review reply from Local connector").click();
  const preview = page.locator("#proposals");
  await expect(preview).toContainText(body);
  await expect(preview).toContainText("requester@north.example");
  await page.getByText("Approve public reply").click();
  await expect(page.locator("#feedback")).toHaveText("Approved reply posted.");
  await expect(page.getByLabel("Reply to")).toHaveValue("My separate draft");
  await expect(preview).toBeEmpty();
  expect(await portal()).toContain(body);
});
