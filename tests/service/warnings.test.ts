import assert from "node:assert/strict";
import test from "node:test";
import { staged } from "./session.ts";
import { warningDesk } from "./warnings.ts";
import { applyLease, claim } from "../../app/schedule/queue.ts";
import { executeWaiting } from "../../app/schedule/apply.ts";
test("two planners and workers emit one lead alert per threshold even across ticket edits", async (t) => {
  const s = await staged(t);
  const { admin, configure, plan, now, work, due, path } = await warningDesk(s);
  const { call, login, db } = s;
  const notices = async (cookie: string) =>
    (await call("GET", "/v1/agent/deadline-alerts", cookie)).json();
  assert.equal((await plan()).planned, 0);
  const agent = await login("agent");
  assert.equal((await configure(true, 0, "denied", agent)).statusCode, 403);
  assert.equal((await configure()).json().revision, 1);
  assert.equal((await configure()).json().revision, 1);
  assert.equal((await configure(true, 0, "conflict")).statusCode, 409);
  assert.deepEqual(
    (await Promise.all([plan(), plan()])).map((p) => p.planned).sort(),
    [0, 4],
  );
  assert.equal(await work(+now() - 1), null);
  assert.deepEqual((await Promise.all([work(), work()])).sort(), [
    "done",
    null,
  ]);
  assert.equal((await notices(admin))[0].stage, "warning");
  assert.deepEqual(await notices(agent), []);
  assert.deepEqual(await notices(await login("admin", "south")), []);
  const edit = await call(
    "PATCH",
    path,
    admin,
    { priority: "high" },
    { "idempotency-key": "edit", "if-match": '"2"' },
  );
  assert.equal(edit.statusCode, 200, edit.body);
  assert.deepEqual(await plan(), { planned: 3, cancelled: 3 });
  assert.equal(await work(), null);
  assert.deepEqual((await Promise.all([work(due), work(due)])).sort(), [
    "done",
    null,
  ]);
  assert.equal((await plan()).planned, 0);
  assert.deepEqual(
    (
      await db.query("SELECT stage FROM deadline_alerts ORDER BY sent_at")
    ).rows.map((a) => a.stage),
    ["warning", "escalation"],
  );
  assert.equal(
    (
      await db.query(
        "SELECT * FROM audit_events WHERE event='action.cancelled'",
      )
    ).rowCount,
    3,
  );
});
for (const change of ["reply", "owner", "disable", "roster"]) {
  test("leased warnings recheck " + change + " at acceptance", async (t) => {
    const s = await staged(t);
    const { db, call } = s;
    const { admin, lead, w, configure, plan, now, path } = await warningDesk(s);
    await configure();
    await plan();
    const job = (await claim(db, w, now))!.lease!;
    const headers = { "if-match": '"2"', "idempotency-key": "change" };
    if (change === "reply")
      assert.equal(
        (
          await call(
            "POST",
            path + "/replies",
            admin,
            { body: "Reply" },
            headers,
          )
        ).statusCode,
        201,
      );
    if (change === "owner")
      assert.equal(
        (await call("PATCH", path, admin, { assignee_id: lead }, headers))
          .statusCode,
        200,
      );
    if (change === "disable")
      assert.equal((await configure(false, 1)).statusCode, 200);
    if (change === "roster")
      await db.query(
        "UPDATE group_members SET lead=false WHERE workspace_id=$1",
        [w],
      );
    assert.equal(await applyLease(db, job, executeWaiting, now), "cancelled");
    assert.equal((await plan()).cancelled, 3);
    assert.equal((await db.query("SELECT * FROM deadline_alerts")).rowCount, 0);
    if (change === "roster") {
      await db.query(
        "UPDATE group_members SET lead=true WHERE workspace_id=$1",
        [w],
      );
      await db.query(
        "UPDATE support_groups SET version=version+1 WHERE workspace_id=$1",
        [w],
      );
      assert.equal((await plan()).planned, 4);
    }
  });
}
