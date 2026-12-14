import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { tx } from "../../app/database.ts";
import {
  schedule,
  claim,
  applyLease,
  runNext,
  type Effect,
} from "../../app/schedule/queue.ts";

test("scheduled work fences concurrent claims, reconciles a crash after acceptance and bounds retries", async (t) => {
  const { db, login, call } = await staged(t);
  const admin = await login("admin"),
    agent = await login("agent"),
    other = await login("admin", "south");
  const w = (await call("GET", "/v1/me", admin)).json().workspace_id;
  const south = (await call("GET", "/v1/me", other)).json().workspace_id;
  const path = "/v1/admin/schedule";
  const id = (
    await call(
      "POST",
      "/v1/me/tickets",
      await login(),
      { subject: "Later", body: "Timing" },
      { "idempotency-key": "ticket" },
    )
  ).json().id;
  const initial = Date.parse("2030-05-01T09:00:00Z");
  let time = initial;
  const now = () => new Date(time);
  const queue = (operation_key: string, expected_version = 1, delay = 0) =>
    tx(db, (c) =>
      schedule(c, {
        workspace_id: w,
        ticket_id: id,
        expected_version,
        operation_key,
        kind: "test",
        revision: 1,
        due_at: new Date(initial + delay),
      }),
    );
  assert.equal(await queue("first", 1, 2000), await queue("first", 1, 2000));
  await assert.rejects(queue("first", 1, 0), /different details/);
  assert.equal(await claim(db, w, now), null);
  time += 2000;
  const pause = (flag: boolean, key: string, who = admin) =>
    call("POST", path, who, { paused: flag }, { "idempotency-key": key });
  assert.equal((await pause(true, "agent", agent)).statusCode, 403);
  await pause(true, "pause");
  assert.equal(await claim(db, w, now), null);
  assert.equal((await call("GET", path, other)).json().paused, false);
  assert.equal((await call("GET", path, other)).json().waiting, 0);
  await pause(false, "resume");
  assert.equal(await claim(db, south, now), null);
  const jobs = await Promise.all([claim(db, w, now), claim(db, w, now)]);
  const leased = jobs.filter((r) => r?.lease);
  assert.equal(leased.length, 1);
  const lease = leased[0]!.lease!;
  let calls = 0;
  const accept: Effect = async () => {
    calls++;
    return "applied";
  };
  const worker = () => runNext(db, w, accept, now);
  assert.equal(await applyLease(db, lease, accept, now), "accepted");
  assert.equal(await applyLease(db, lease, accept, now), "accepted");
  assert.equal(calls, 1);
  assert.equal(await worker(), null);
  time += 60000;
  assert.equal(await worker(), "done");
  assert.equal(await applyLease(db, lease, accept, now), "superseded");
  assert.equal(calls, 1);
  await queue("stale");
  await db.query("UPDATE tickets SET version=version+1 WHERE id=$1", [id]);
  assert.equal(await worker(), "cancelled");
  assert.equal(calls, 1);
  await queue("paused-in-flight", 2);
  const inFlight = (await claim(db, w, now))!.lease!;
  await pause(true, "hold");
  assert.equal(await applyLease(db, inFlight, accept, now), "paused");
  await pause(false, "release");
  assert.equal(await worker(), "done");
  await queue("abandoned", 2);
  const abandoned = (await claim(db, w, now))!.lease!;
  time += 60000;
  const replacement = (await claim(db, w, now))!.lease!;
  assert.notEqual(abandoned.lease_id, replacement.lease_id);
  assert.equal(await applyLease(db, abandoned, accept, now), "superseded");
  time += 60000;
  await assert.rejects(
    runNext(
      db,
      w,
      async () => {
        throw Error("Interrupted");
      },
      now,
    ),
    /Interrupted/,
  );
  time += 60000;
  assert.equal(await worker(), "failed");
  assert.equal(await worker(), null);
  assert.equal(calls, 2);
  assert.equal((await db.query("SELECT * FROM action_effects")).rowCount, 2);
  const status = (await call("GET", path, admin)).json();
  assert.equal(status.failed, 1);
  assert.equal(
    status.items.find((i: { state: string }) => i.state === "failed").attempts,
    3,
  );
});
