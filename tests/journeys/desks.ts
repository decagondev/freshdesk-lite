import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { journey } from "./browser.ts";
import { configure } from "../service/form-fixture.ts";
import { dispatchNotice } from "../../app/notifications.ts";
type Stage = Awaited<ReturnType<typeof journey>>;
type Desk = {
  workspace: string;
  type: string;
  field: string;
  answer: string | number;
  label: string;
  staff: string;
  events: string[];
};
const matrix: Desk[] = JSON.parse(
  readFileSync(
    new URL("../../evals/configured-desks.json", import.meta.url),
    "utf8",
  ),
);
const key = () => ({ "idempotency-key": randomUUID() });
async function exercise(stage: Stage, d: Desk) {
  const { call, login, browser, signIn, db } = stage;
  const { admin, amount, checked, config, type_id, publish } = await configure(
    stage,
    d.workspace,
    d.type,
    {
      label: d.field,
      position: 1,
      visibility: "public",
      active: true,
      ...(typeof d.answer === "string"
        ? { kind: "choice", options: [{ key: d.answer, label: d.label }] }
        : { kind: "number", min: 0, max: 4 }),
    },
  );
  const agent = await login("agent", d.workspace);
  const customer = await login("requester", d.workspace);
  const me = (await call("GET", "/v1/me", agent)).json().id;
  const group = (
    await call(
      "POST",
      "/v1/agent/groups",
      admin,
      {
        action: "create",
        name: "Front desk",
        roster: [{ id: me, lead: true }],
      },
      key(),
    )
  ).json();
  const current = await publish("fields", {
    id: checked.id,
    type_id,
    version: config.version,
    field: {
      label: d.staff,
      kind: "checkbox",
      active: true,
      visibility: "staff",
      position: 2,
      requiredFor: ["resolved"],
    },
  });
  const control = async (enabled: boolean) => {
    assert.equal(
      (await call("POST", "/v1/admin/notifications", admin, { enabled }, key()))
        .statusCode,
      200,
    );
    assert.equal(
      (
        await call(
          "POST",
          "/v1/agent/alerts",
          agent,
          { assignments: enabled, replies: enabled },
          key(),
        )
      ).statusCode,
      200,
    );
  };
  await control(true);
  const person = await browser.newPage({
      viewport: { width: 375, height: 810 },
    }),
    staff = await browser.newPage();
  person.setDefaultTimeout(10000);
  staff.setDefaultTimeout(10000);
  await signIn(person, "requester", d.workspace);
  await person.getByLabel("Subject").fill("Display issue");
  await person.getByLabel("Message").fill("Screen is blank");
  const input = person.getByRole(
    typeof d.answer === "string" ? "combobox" : "spinbutton",
    { name: d.field, exact: true },
  );
  if (typeof d.answer === "string") await input.selectOption(d.answer);
  else await input.fill(String(d.answer));
  await expect(person.locator("main")).not.toContainText(
    /Reviewed|Internal key/,
  );
  await person.getByText("Submit request").click();
  await person.getByText("View request").click();
  await expect(person.locator("dd")).toHaveText(d.label);
  const id = new URL(person.url()).searchParams.get("requests")!;
  const path = "/v1/agent/tickets/" + id;
  const assignment = { ...key(), "if-match": '"1"' };
  for (let i = 0; i < 2; i++)
    assert.equal(
      (
        await call("PATCH", path, admin, { group_id: group.id }, assignment)
      ).json().version,
      2,
    );
  await signIn(staff, "agent", d.workspace);
  await staff.getByRole("link", { name: "Unassigned 1" }).click();
  await staff.getByLabel("Support group").selectOption(group.id);
  await staff.getByLabel("Request type").selectOption(type_id);
  await staff.getByText("Apply", { exact: true }).click();
  await expect(staff).toHaveURL(/group=/);
  await staff.getByRole("button", { name: "Claim #1" }).click();
  await expect(staff.locator("#feedback")).toContainText("claimed");
  await staff.getByRole("link", { name: "Mine 1" }).click();
  await staff.getByRole("link", { name: /Display issue/ }).click();
  await staff.getByLabel(d.staff).selectOption("false");
  await staff
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("resolved");
  await staff.getByText("Save changes").click();
  await expect(staff.locator("#feedback")).toHaveText("Changes saved.");
  await person.reload();
  await expect(person.locator(".state")).toHaveText(/resolved/i);
  await expect(person.locator("main")).not.toContainText(
    /Reviewed|Internal key/,
  );
  await person.getByLabel("Your reply").fill("Still affected");
  await person.getByText("Send reply").click();
  await expect(person.locator(".state")).toHaveText(/open/i);
  await staff.reload();
  await expect(staff.getByLabel(d.staff)).toHaveValue("false");
  assert.equal((await call("GET", path, customer)).statusCode, 403);
  const outsider = await login(
    "agent",
    d.workspace === "north" ? "south" : "north",
  );
  assert.equal((await call("GET", path, outsider)).statusCode, 404);
  for (let i = 0; i < 4; i++)
    assert.equal((await dispatchNotice(db))?.state, "accepted");
  assert.equal(await dispatchNotice(db), null);
  const events = await db.query(
    `SELECT e.kind,o.audience,d.payload FROM notification_events e JOIN notification_outbox o ON (e.workspace_id,e.id)=(o.workspace_id,o.event_id)
 JOIN simulated_deliveries d ON d.send_key=o.id::text WHERE ticket_id=$1 ORDER BY e.kind`,
    [id],
  );
  assert.deepEqual(
    events.rows.map((x) => x.kind),
    d.events,
  );
  for (const { audience, payload } of events.rows) {
    assert.equal(
      payload.to,
      (audience === "customer" ? "requester" : "agent") +
        "@" +
        d.workspace +
        ".example",
    );
    assert.doesNotMatch(
      payload.text,
      /Display issue|Still affected|Reviewed|blank/,
    );
  }
  async function reset() {
    await control(false);
    const updated = await publish("forms", {
      action: "default",
      version: current.version,
      id: null,
    });
    const { id: type, active, ...form } = updated.types[0];
    await publish("forms", {
      action: "update",
      version: updated.version,
      id: type,
      active: false,
      form,
    });
    const retired = await call(
      "POST",
      "/v1/agent/groups",
      admin,
      {
        action: "update",
        ...group,
        active: false,
        name: "Front desk",
        roster: [{ id: me, lead: true }],
      },
      key(),
    );
    assert.equal(retired.statusCode, 200);
    await staff.reload();
    await expect(staff.getByText("Answer history (2)")).toBeVisible();
    const history = (await call("GET", path, agent)).json();
    assert.equal(history.status, "open");
    assert.equal(history.ticket_type.active, false);
    assert.equal(history.answer_history[0].after, false);
    assert.equal(history.answer_history[1].after, d.answer);
    await person
      .getByRole("link", { name: "New request", exact: true })
      .click();
    await expect(
      person.getByRole("heading", { name: "How can we help?" }),
    ).toBeVisible();
    await expect(person.getByLabel(d.field)).toHaveCount(0);
    await staff.close();
    await person.close();
  }
  return { reset, id, type_id, field: amount.id, version: current.version };
}
export async function desks(stage: Stage) {
  const result: Awaited<ReturnType<typeof exercise>>[] = [];
  for (const row of matrix) result.push(await exercise(stage, row));
  return {
    desks: result,
    async reset() {
      for (const workspace of result) await workspace.reset();
      assert.equal(await dispatchNotice(stage.db), null);
      assert.equal(
        (await stage.db.query("SELECT * FROM simulated_deliveries")).rowCount,
        8,
      );
    },
  };
}
