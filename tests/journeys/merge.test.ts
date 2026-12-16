import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";
import { pairDesk } from "../service/case-pair.ts";
test("supervisor commits a reviewed merge and the signed-in requester can reply on the old link", async (t) => {
  const s = await journey(t, undefined, { merges: true }),
    { first: a, second: b } = await pairDesk(s);
  const staff = await s.browser.newPage();
  await s.signIn(staff, "admin");
  await staff.goto(s.base + "/?ticket=" + a.id);
  await staff.getByText("Review a duplicate").click();
  await staff.getByLabel("Ticket number to keep").fill(String(b.number));
  await staff.getByText("Preview merge").click();
  await staff.getByLabel("Reason for merging").fill("One request");
  await staff.getByLabel("I reviewed both tickets").check();
  await staff.getByRole("button", { name: "Merge into #" + b.number }).click();
  await expect(staff).toHaveURL(s.base + "/?ticket=" + b.id);
  await expect(staff.getByText(/Merged from/)).toBeVisible();
  const customer = await s.browser.newPage({
    viewport: { width: 380, height: 820 },
  });
  await s.signIn(customer);
  await customer.goto(s.base + "/?requests=" + a.id);
  await expect(
    customer.getByText("Your message will go to request #" + b.number + "."),
  ).toBeVisible();
  await customer.getByLabel("Your reply").fill("Following up");
  await customer.getByText("Send reply").click();
  await expect(customer).toHaveURL(s.base + "/?requests=" + b.id);
  await expect(customer.getByText("Following up")).toBeVisible();
  await expect(customer.getByText("One request")).toHaveCount(0);
});
