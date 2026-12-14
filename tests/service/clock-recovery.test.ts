import test from "node:test";
import assert from "node:assert/strict";
import { labels, shadow } from "../../ops/clock-shadow.ts";
import { claim, applyLease } from "../../app/schedule/queue.ts";
import { executeWaiting } from "../../app/schedule/apply.ts";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { warningDesk } from "./warnings.ts";
import { enable, basePolicy } from "./targets.ts";
test("shadow clocks report exact discrepancies with delivery disabled", () => {
  assert.deepEqual(shadow(), {
    delivery: false,
    timelines: 7,
    differences: [],
  });
  const sample = labels();
  sample.resolution[0].paused++;
  sample.reply[0].expected[0][4] = "waiting";
  const result = shadow(sample);
  assert.equal(result.delivery, false);
  assert.deepEqual(
    result.differences.map((d) => d.field),
    ["reply 1", "paused minutes"],
  );
  assert.equal(result.differences[1].expected, 331);
  assert.equal(result.differences[1].actual, 330);
  assert.equal(shadow().differences.length, 0);
});
test("daily peak crosses both batch limits and recovers abandoned and accepted leases after a policy edit", async (t) => {
  const s = await staged(t);
  const { call, login, db } = s,
    { post } = files(s);
  const { admin, w, id, configure, now, work, plan, due } =
    await warningDesk(s);
  const requester = await login();
  const { group_id } = (
    await db.query("SELECT group_id FROM tickets WHERE id=$1", [id])
  ).rows[0];
  const change = await post("/v1/admin/targets", admin, {
    calendar_revision: 1,
    policy: {
      ...basePolicy,
      revision: 1,
      defaults: { first: 30, next: 20, resolution: 480 },
    },
  });
  assert.equal(change.statusCode, 200);
  for (let i = 1; i < 26; i++) {
    const ticket = await post("/v1/me/tickets", requester, {
      subject: "Peak " + i,
      body: "Question",
    });
    assert.equal(ticket.statusCode, 201, ticket.body);
    const patch = await call(
      "PATCH",
      "/v1/agent/tickets/" + ticket.json().id,
      admin,
      { group_id },
      { "if-match": '"1"', "idempotency-key": "peak-" + i },
    );
    assert.equal(patch.statusCode, 200, patch.body);
  }
  const periods = await db.query(
    "SELECT policy_revision,minutes,count(*)::int AS total FROM current_intervals WHERE workspace_id=$1 AND kind='first' GROUP BY 1,2 ORDER BY 1",
    [w],
  );
  assert.deepEqual(periods.rows, [
    { policy_revision: 1, minutes: 120, total: 1 },
    { policy_revision: 2, minutes: 30, total: 25 },
  ]);
  // Compress the desk's morning deadlines into the same instant.
  await db.query(
    "UPDATE service_intervals SET due_at=$2 WHERE workspace_id=$1 AND kind='first'",
    [w, new Date(due)],
  );
  assert.equal((await plan()).planned, 0);
  await configure();
  assert.equal((await plan()).planned, 50);
  const abandoned = (await claim(db, w, now))!.lease!;
  const accepted = (await claim(db, w, now))!.lease!;
  assert.equal(await applyLease(db, accepted, executeWaiting, now), "accepted");
  // Both workers disappear before acknowledging. Restart after lease expiry.
  const restart = +now() + 61000;
  assert.equal(
    await applyLease(db, abandoned, executeWaiting, () => new Date(restart)),
    "superseded",
  );
  assert.equal((await plan()).planned, 50);
  assert.equal((await plan()).planned, 4);
  for (const time of [restart, due]) {
    for (let i = 0; i < 26; i++) assert.equal(await work(time), "done");
    assert.equal(await work(time), null);
  }
  const result = await db.query(
    "SELECT stage,count(DISTINCT ticket_id)::int AS total FROM deadline_alerts WHERE workspace_id=$1 GROUP BY 1 ORDER BY 1",
    [w],
  );
  assert.deepEqual(result.rows, [
    { stage: "escalation", total: 26 },
    { stage: "warning", total: 26 },
  ]);
  assert.equal(
    (await db.query("SELECT * FROM action_effects WHERE workspace_id=$1", [w]))
      .rowCount,
    52,
  );
  assert.equal((await plan()).planned, 0);
});
test("stop both clocks and alerts atomically, retain history and continue ticket work", async (t) => {
  const s = await staged(t);
  const { db, call, login } = s,
    { post } = files(s);
  const { admin, w, path, configure, now, work, plan, due } =
    await warningDesk(s);
  const other = await login("admin", "south");
  await enable(s, other);
  const stop = (cookie = admin, alerts = 1, key = "stop") =>
    post("/v1/admin/targets/stop", cookie, { policy: 1, alerts }, key);
  assert.equal((await stop(await login("agent"))).statusCode, 403);
  await configure();
  assert.equal((await stop(admin, 0, "stale")).statusCode, 409);
  await plan();
  assert.equal(await work(), "done");
  const at = () => new Date(due);
  const lease = (await claim(db, w, at))!.lease!;
  assert.equal((await stop()).json().stopped, true);
  assert.equal((await stop()).json().stopped, true);
  assert.equal(await applyLease(db, lease, executeWaiting, at), "cancelled");
  assert.deepEqual(await plan(), { planned: 0, cancelled: 2 });
  assert.equal(
    (
      await db.query("SELECT * FROM current_intervals WHERE workspace_id=$1", [
        w,
      ])
    ).rowCount,
    0,
  );
  assert.equal(
    (
      await db.query(
        "SELECT * FROM audit_events WHERE event='deadline.stopped'",
      )
    ).rowCount,
    1,
  );
  assert.equal(
    (await db.query("SELECT * FROM deadline_alerts WHERE workspace_id=$1", [w]))
      .rowCount,
    1,
  );
  assert.equal(
    (await call("GET", "/v1/admin/targets", other)).json().policy.enabled,
    true,
  );
  const reply = await call(
    "POST",
    path + "/replies",
    admin,
    { body: "Still working" },
    { "idempotency-key": "after-stop", "if-match": '"2"' },
  );
  assert.equal(reply.statusCode, 201, reply.body);
  assert.equal(
    (
      await db.query("SELECT * FROM service_intervals WHERE workspace_id=$1", [
        w,
      ])
    ).rowCount,
    2,
  );
  assert.equal(
    (
      await post("/v1/admin/targets", admin, {
        calendar_revision: 1,
        policy: { ...basePolicy, revision: 2 },
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (
      await db.query("SELECT * FROM current_intervals WHERE workspace_id=$1", [
        w,
      ])
    ).rowCount,
    0,
  );
  assert.equal(
    (await call("GET", "/v1/admin/deadline-alerts", admin)).json().enabled,
    false,
  );
});
