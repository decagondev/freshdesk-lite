import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { enable, weekdays, defaults, basePolicy } from "./targets.ts";
import {
  responses,
  responseState,
  syncResponses,
  type Input,
} from "../../app/deadlines/responses.ts";
import { tx } from "../../app/database.ts";
import { dispatchNotice } from "../../app/notifications.ts";

test("first and next replies replay against labelled conversation timelines and an injected clock", () => {
  const cases = JSON.parse(readFileSync("evals/responses.json", "utf8"));
  assert.equal(cases.length, 4);
  for (const item of cases) {
    const events: Input[] = item.events.map(
      ([version, kind, at]: [number, string, string]) => ({
        version,
        kind: kind === "off" ? "customer" : kind,
        at: new Date(at),
        ...(kind === "customer"
          ? { calendar: weekdays, targets: defaults }
          : {}),
      }),
    );
    const now = new Date(item.asOf);
    const rows = responses(events, now);
    assert.deepEqual(
      rows.map((r) => [
        r.kind,
        r.version,
        r.due,
        r.finishVersion,
        responseState(r, +now),
      ]),
      item.expected.map(
        ([type, v, due, end, state]: [
          string,
          number,
          string,
          number | null,
          string,
        ]) => [type, v, Date.parse(due), end, state],
      ),
      item.name,
    );
    assert.deepEqual(responses([...events, ...events], now), rows);
  }
});
test("receipts, notes and edits leave the earliest unanswered deadline intact, with one subsequent interval", async (t) => {
  const s = await staged(t);
  const { db, login, call } = s;
  const { post } = files(s);
  const owner = await login(),
    admin = await login("admin"),
    agent = await login("agent"),
    other = await login("agent", "south");
  await enable(s, admin);
  await db.query(
    "UPDATE workspaces SET customer_updates=true WHERE slug='north'",
  );
  const { id } = (
    await post("/v1/me/tickets", owner, {
      subject: "Statement",
      body: "Please help",
    })
  ).json();
  const staff = "/v1/agent/tickets/" + id,
    portal = "/v1/me/tickets/" + id;
  const timeline = async () =>
    (await call("GET", staff, agent)).json().replies_due;
  const write = (suffix: string, version: number, key: string = randomUUID()) =>
    call(
      "POST",
      staff + "/" + suffix,
      agent,
      { body: "Response" },
      { "if-match": '"' + version + '"', "idempotency-key": key },
    );
  const original = await timeline();
  assert.equal(original[0].kind, "first");
  assert.equal(original[0].state, "waiting");
  assert.equal((await dispatchNotice(db))?.state, "accepted");
  assert.equal((await write("notes", 1)).statusCode, 201);
  assert.equal(
    (
      await call(
        "PATCH",
        staff,
        agent,
        { priority: "urgent" },
        { "if-match": '"2"', "idempotency-key": "edit" },
      )
    ).statusCode,
    200,
  );
  const publish = async (revision: number, enabled: boolean) => {
    const result = await post("/v1/admin/targets", admin, {
      calendar_revision: 1,
      policy: {
        ...basePolicy,
        revision,
        enabled,
        defaults: { first: 5, next: 15, resolution: 60 },
      },
    });
    assert.equal(result.statusCode, 200);
  };
  await publish(1, true);
  const follow = async () =>
    assert.equal(
      (await post(portal + "/replies", owner, { body: "Again" })).statusCode,
      201,
    );
  await follow();
  assert.deepEqual(await timeline(), original);
  assert.equal((await write("replies", 4, "once")).statusCode, 201);
  assert.equal((await write("replies", 4, "once")).statusCode, 201);
  assert.equal((await write("replies", 5)).statusCode, 201);
  await follow();
  const rows = await timeline();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].state, "met");
  assert.equal(rows[0].finish_version, 5);
  assert.equal(rows[0].policy_revision, 1);
  assert.equal(rows[0].due_at, original[0].due_at);
  assert.equal(rows[1].kind, "next");
  assert.equal(rows[1].policy_revision, 2);
  assert.equal(rows[1].minutes, 15);
  const w = (await call("GET", "/v1/me", admin)).json().workspace_id;
  await tx(db, (c) => syncResponses(c, w, id));
  assert.deepEqual(await timeline(), rows);
  assert.equal((await call("GET", staff, other)).statusCode, 404);
  assert.doesNotMatch(
    (await call("GET", portal, owner)).body,
    /replies_due|policy_revision/,
  );
  await publish(2, false);
  assert.equal(await timeline(), null);
  await publish(3, true);
  assert.equal(await timeline(), null);
  await follow();
  const fresh = await timeline();
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].policy_revision, 4);
  assert.equal(
    (
      await db.query(
        "SELECT * FROM service_intervals WHERE kind IN ('first','next')",
      )
    ).rowCount,
    3,
  );
});
