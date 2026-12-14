import assert from "node:assert/strict";
import type { staged } from "./session.ts";
import { files } from "./documents.ts";
import { enable } from "./targets.ts";
import { prepareWarnings } from "../../app/deadlines/warnings.ts";
import { runNext } from "../../app/schedule/queue.ts";
import { executeWaiting } from "../../app/schedule/apply.ts";
export async function warningDesk(s: Awaited<ReturnType<typeof staged>>) {
  const { login, db, call } = s,
    { post } = files(s);
  const admin = await login("admin");
  const { id: lead, workspace_id: w } = (
    await call("GET", "/v1/me", admin)
  ).json();
  await enable(s, admin);
  const team = await post("/v1/agent/groups", admin, {
    action: "create",
    name: "First",
    roster: [{ id: lead, lead: true }],
  });
  assert.equal(team.statusCode, 200, team.body);
  const { id } = (
    await post("/v1/me/tickets", await login(), {
      subject: "Timing",
      body: "Question",
    })
  ).json();
  const path = "/v1/agent/tickets/" + id;
  const patch = await call(
    "PATCH",
    path,
    admin,
    { group_id: team.json().id },
    { "if-match": '"1"', "idempotency-key": "group" },
  );
  assert.equal(patch.statusCode, 200, patch.body);
  const start = Date.now(),
    due = start + 600000;
  await db.query(
    "UPDATE service_intervals SET due_at=$1 WHERE kind='first' AND ticket_id=$2",
    [new Date(due), id],
  );
  const now = () => new Date(start);
  const plan = () => prepareWarnings(db, w, now);
  const work = (at = start) =>
    runNext(db, w, executeWaiting, () => new Date(at));
  const configure = (
    enabled = true,
    revision = 0,
    key = "settings-" + revision,
    cookie = admin,
  ) =>
    post(
      "/v1/admin/deadline-alerts",
      cookie,
      { enabled, minutes: 10, revision },
      key,
    );
  return { admin, w, lead, id, path, now, due, plan, work, configure };
}
