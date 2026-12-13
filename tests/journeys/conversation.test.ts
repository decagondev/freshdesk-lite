import test from "node:test";
import { expect } from "@playwright/test";
import { journey } from "./browser.ts";

test("an agent can hand off, keep distinct drafts through conflicts and publish only a reply", async (t) => {
  const { browser, signIn } = await journey(t);
  const user = await browser.newPage();
  const agent = await browser.newPage();
  await signIn(user);
  await user.getByLabel("Subject").fill("Statement");
  await user.getByLabel("Message").fill("Missing statement");
  await user.getByRole("button", { name: /Submit request/ }).click();
  await user.getByText("View request").click();
  await signIn(agent, "agent");
  await agent.getByRole("link", { name: /Statement/ }).click();
  await expect(agent.locator(".properties")).toContainText("Via portal");
  const owner = agent.getByRole("combobox", { name: "Assignee" });
  await expect(owner.locator("option")).toHaveText([
    "Unassigned",
    "Alex",
    "Robin",
  ]);
  await owner.selectOption({ label: "Robin" });
  await agent.getByRole("combobox", { name: "Priority" }).selectOption("high");
  await agent.getByRole("combobox", { name: "Status" }).selectOption("pending");
  await agent.getByText("Save changes").click();
  await expect(agent.locator("#feedback")).toHaveText("Changes saved.");
  await agent.getByText(/Property history/).click();
  await expect(agent.locator(".properties li")).toContainText(
    "owner from unassigned to Robin",
  );
  const reply = agent.getByLabel("Reply to requester@north.example");
  await reply.fill("Will check");
  await agent
    .getByRole("button", { name: "Private note", exact: true })
    .click();
  const note = agent.getByLabel(/Staff only/);
  await note.fill("Internal detail");
  await user.getByLabel("Your reply").fill("December");
  await user.getByText("Send reply").click();
  await expect(user.locator("article").last()).toContainText("December");
  await agent.getByText("Add private note").click();
  await expect(agent.locator("#feedback")).toContainText("This ticket changed");
  await expect(note).toHaveValue("Internal detail");
  await expect(agent.locator("article").last()).toContainText("December");
  await agent.getByText("Add private note").click();
  await expect(agent.locator(".message.note")).toContainText("Internal detail");
  await agent.getByText("Public reply").click();
  await expect(reply).toHaveValue("Will check");
  await agent.getByText("Send reply").click();
  await expect(agent.locator("#feedback")).toContainText("Reply posted");
  await expect(agent.locator("article")).toHaveCount(4);
  await user.reload();
  await expect(user.locator("article p")).toHaveText([
    "Missing statement",
    "December",
    "Will check",
  ]);
  await expect(user.locator("main")).not.toContainText("Internal detail");
});
