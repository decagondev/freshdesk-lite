import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";

test("Waiting labels keep their original revisions through reopening and follow-up", async (t) => {
  const { login, call, db } = await staged(t);
  const admin = await login("admin"),
    agent = await login("agent"),
    requester = await login(),
    south = await login("admin", "south");
  const path = "/v1/admin/statuses";
  const headers = (key: string = randomUUID()) => ({ "idempotency-key": key });
  const save = (data: Record<string, unknown>, cookie = admin, key?: string) =>
    call("POST", path, cookie, data, headers(key));
  const create = {
    action: "create",
    label: "Waiting on parts",
    state: "pending",
  };
  assert.equal((await save(create, agent)).statusCode, 403);
  assert.equal((await save({ ...create, label: "Closed" })).statusCode, 400);
  const a = (await save(create, admin, "once")).json();
  assert.deepEqual((await save(create, admin, "once")).json(), a);
  const b = (await save({ ...create, label: "Waiting for courier" })).json();
  const foreign = (await save(create, south)).json();
  const finished = (
    await save({ ...create, label: "Filed", state: "closed" })
  ).json();
  const resolved = (
    await save({ ...create, label: "Fixed", state: "resolved" })
  ).json();
  const id = (
    await call(
      "POST",
      "/v1/me/tickets",
      requester,
      { subject: "Fault", body: "No sound" },
      headers(),
    )
  ).json().id;
  const change = (version: number, status: string) =>
    call(
      "PATCH",
      "/v1/agent/tickets/" + id,
      agent,
      { status },
      { ...headers(), "if-match": '"' + version + '"' },
    );
  const reply = () =>
    call(
      "POST",
      "/v1/me/tickets/" + id + "/replies",
      requester,
      { body: "Again" },
      headers(),
    );
  assert.equal((await change(1, foreign.id)).statusCode, 422);
  assert.equal((await change(1, finished.id)).statusCode, 409);
  assert.equal((await change(1, a.id)).json().status, "pending");
  assert.equal(
    (await change(2, b.id)).json().status_label,
    "Waiting for courier",
  );
  const rename = {
    ...a,
    action: "update",
    active: true,
    label: "Parts ordered",
  };
  assert.equal((await save({ ...rename, state: "closed" })).statusCode, 400);
  assert.equal((await save(rename)).statusCode, 200);
  assert.equal((await save(rename)).statusCode, 409);
  assert.equal(
    (await save({ ...rename, ...b, label: "Out for delivery" })).statusCode,
    200,
  );
  assert.equal(
    (await save({ ...rename, version: 2, active: false })).statusCode,
    200,
  );
  assert.equal((await change(3, a.id)).statusCode, 422);
  const view = await call("GET", "/v1/me/tickets/" + id, requester);
  assert.equal(view.json().status, "pending");
  assert.doesNotMatch(view.body, /Waiting|delivery|status_id|Parts/);
  assert.equal((await reply()).json().status, "open");
  const row = async () =>
    (await call("GET", "/v1/agent/tickets/" + id, agent)).json();
  assert.equal((await row()).status_id, null);
  assert.equal((await change(4, b.id)).json().status_version, 2);
  assert.equal((await change(5, resolved.id)).json().status, "resolved");
  assert.equal((await reply()).json().status, "open");
  assert.equal((await change(7, "resolved")).statusCode, 200);
  assert.equal((await change(8, finished.id)).json().status, "closed");
  assert.equal((await change(9, "open")).statusCode, 409);
  const follow = (await reply()).json();
  assert.notEqual(follow.id, id);
  assert.equal(follow.status, "open");
  assert.equal((await row()).status_label, "Filed");
  const changes = (await row()).changes;
  assert.deepEqual(
    changes
      .slice(0, 4)
      .map(
        (c: { values: { status_label: string | null } }) =>
          c.values.status_label,
      ),
    ["Waiting on parts", "Waiting for courier", null, "Out for delivery"],
  );
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int n FROM status_revisions WHERE status_id=$1",
        [a.id],
      )
    ).rows[0].n,
    3,
  );
});
