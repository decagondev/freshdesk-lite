import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { executeWaiting } from "../../app/schedule/apply.ts";
import { applyLease, claim, runNext } from "../../app/schedule/queue.ts";

test("waiting rules use elapsed hours, separate revisions, customer activity and normal closure", async (t) => {
  const { db, call, login } = await staged(t);
  const admin = await login("admin"),
    owner = await login(),
    agent = await login("agent"),
    other = await login("admin", "south");
  const w = (await call("GET", "/v1/me", agent)).json().workspace_id;
  const url = "/v1/admin/schedule/rules";
  const post = (
    path: string,
    data: Record<string, unknown>,
    actor = admin,
    key: string = randomUUID(),
  ) => call("POST", path, actor, data, { "idempotency-key": key });
  const config = (
    kind: string,
    enabled: boolean,
    revision: number,
    key: string = randomUUID(),
    cookie = admin,
  ) => post(url, { kind, hours: 48, enabled, revision }, cookie, key);
  const friday = "2030-05-03T16:00:00.000Z";
  const preview = await post(url + "/preview", { hours: 48, from: friday });
  assert.equal(preview.json().due, "2030-05-05T16:00:00.000Z");
  assert.equal(
    (await config("remind", true, 0, "test", agent)).statusCode,
    403,
  );
  assert.equal((await config("remind", true, 0, "enable")).json().revision, 1);
  assert.equal((await config("remind", true, 0, "enable")).json().revision, 1);
  assert.equal((await config("remind", true, 0)).statusCode, 409);
  assert.equal((await call("GET", url, other)).json()[0].enabled, false);
  const make = async (status: string) => {
    const { id } = (
      await post(
        "/v1/me/tickets",
        { subject: "Waiting", body: "Question" },
        owner,
      )
    ).json();
    const res = await call(
      "PATCH",
      "/v1/agent/tickets/" + id,
      agent,
      { status },
      { "if-match": '"1"', "idempotency-key": randomUUID() },
    );
    assert.equal(res.statusCode, 200, res.body);
    return id;
  };
  const view = async (id: string) =>
    (await call("GET", "/v1/agent/tickets/" + id, agent)).json();
  await make("resolved");
  assert.equal((await db.query("SELECT * FROM delayed_actions")).rowCount, 0);
  const waiting = await make("pending");
  const {
    rows: [job],
  } = await db.query("SELECT * FROM delayed_actions");
  assert.equal(job.revision, 1);
  assert.equal(job.kind, "remind");
  const due = job.due_at.getTime();
  assert.ok(Math.abs(due - Date.now() - 48 * 3600000) < 30000);
  const now = () => new Date(due + 3600000);
  const worker = () => runNext(db, w, executeWaiting, now);
  assert.equal(
    await runNext(db, w, executeWaiting, () => new Date(due - 1)),
    null,
  );
  assert.equal(await worker(), "done");
  assert.equal((await view(waiting)).follow_up, true);
  assert.doesNotMatch(
    (await call("GET", "/v1/me/tickets/" + waiting, owner)).body,
    /follow_up/,
  );
  assert.equal((await config("close", true, 0)).statusCode, 200);
  const cancelled = await make("pending");
  await config("remind", false, 1);
  assert.equal(await worker(), "cancelled");
  assert.equal((await view(waiting)).follow_up, false);
  assert.equal((await view(cancelled)).follow_up, false);
  const replied = await make("resolved");
  const lease = (await claim(db, w, now))!.lease!;
  const answer = await post(
    "/v1/me/tickets/" + replied + "/replies",
    { body: "Still needs help" },
    owner,
  );
  assert.equal(answer.statusCode, 201, answer.body);
  assert.equal(await applyLease(db, lease, executeWaiting, now), "cancelled");
  assert.equal((await view(replied)).status, "open");
  const ready = await make("resolved");
  const last = (await claim(db, w, now))!.lease!;
  assert.equal(await applyLease(db, last, executeWaiting, now), "accepted");
  assert.equal((await view(ready)).status, "closed");
  assert.equal(
    await runNext(
      db,
      w,
      executeWaiting,
      () => new Date(now().getTime() + 60000),
    ),
    "done",
  );
  assert.equal(await worker(), null);
  assert.equal(
    (
      await db.query(
        "SELECT * FROM audit_events WHERE event='action.auto_closed'",
      )
    ).rowCount,
    1,
  );
  assert.equal(
    (await db.query("SELECT * FROM notification_outbox")).rowCount,
    0,
  );
});
