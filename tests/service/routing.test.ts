import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
const path = "/v1/admin/routing";
const key = () => ({ "idempotency-key": randomUUID() });
const base = {
  enabled: true,
  name: "Basic",
  mailbox: "help@north.example",
  contains: "INVOICE",
  assignee: null,
  priority: "normal",
};
test("preview uses ordered literal matches with no writes", async (t) => {
  const { call, db, login } = await staged(t);
  const admin = await login("admin");
  const rules = [
    { ...base, enabled: false },
    { ...base, contains: "[1]", priority: "urgent" },
    base,
    { ...base, mailbox: null, contains: "[1]", priority: "high" },
  ];
  const counts = async () =>
    (
      await db.query(
        "SELECT (SELECT count(*) FROM tickets),(SELECT count(*) FROM audit_events) events,(SELECT count(*) FROM receipts) receipts,(SELECT count(*) FROM routing_versions) versions",
      )
    ).rows;
  const before = await counts();
  const labels = JSON.parse(readFileSync("evals/routing.json", "utf8")) as [
    string,
    boolean,
    string | null,
    string,
    number | null,
    string | null,
  ][];
  for (const [label, enabled, mailbox, subject, position, priority] of labels) {
    const preview = await call("POST", path + "/preview", admin, {
      config: { enabled, rules },
      sample: { mailbox, subject },
    });
    assert.equal(preview.statusCode, 200, label);
    const result = preview.json();
    assert.equal(
      result.reason,
      !enabled ? "disabled" : position ? "matched" : "no_match",
      label,
    );
    assert.equal(result.position ?? null, position, label);
    assert.equal(result.action?.priority ?? null, priority, label);
    if (position)
      assert.deepEqual(result.conditions, {
        mailbox: rules[position - 1].mailbox,
        contains: rules[position - 1].contains,
      });
  }
  assert.deepEqual(await counts(), before);
});
test("publication is admin only, versioned, tenant scoped and validates all targets", async (t) => {
  const { call, db, login } = await staged(t);
  const admin = await login("admin"),
    other = await login("admin", "south");
  const member = async (email: string) =>
    (await db.query("SELECT id FROM members WHERE email=$1", [email])).rows[0]
      .id as string;
  const local = await member("agent@north.example");
  const payload = (rule: object) => ({
    version: 0,
    config: { enabled: true, rules: [{ ...base, ...rule }] },
  });
  const body = payload({ assignee: local });
  for (const who of [await login(), await login("agent")]) {
    assert.equal((await call("GET", path, who)).statusCode, 403);
    assert.equal((await call("POST", path, who, body, key())).statusCode, 403);
    assert.equal(
      (
        await call("POST", path + "/preview", who, {
          config: body.config,
          sample: { subject: "invoice", mailbox: null },
        })
      ).statusCode,
      403,
    );
  }
  for (const assignee of [
    randomUUID(),
    await member("agent@south.example"),
    await member("requester@north.example"),
  ]) {
    assert.equal(
      (await call("POST", path, admin, payload({ assignee }), key()))
        .statusCode,
      422,
    );
  }
  for (const bad of [
    { mailbox: null, contains: null },
    { priority: null },
    { contains: " " },
    { enabled: "false" },
    { priority: "fast" },
  ])
    assert.equal(
      (await call("POST", path, admin, payload(bad), key())).statusCode,
      400,
    );
  const retry = key();
  const attempts = await Promise.all(
    [retry, retry].map((k) => call("POST", path, admin, body, k)),
  );
  for (const a of attempts) assert.deepEqual(a.json(), { version: 1 });
  assert.equal((await call("POST", path, admin, body, key())).statusCode, 409);
  assert.deepEqual((await call("GET", path, admin)).json(), {
    version: 1,
    ...body.config,
  });
  assert.deepEqual((await call("GET", path, other)).json(), {
    version: 0,
    enabled: false,
    rules: [],
  });
  await db.query("UPDATE members SET active=false WHERE id=$1", [local]);
  assert.equal(
    (await call("POST", path, admin, { ...body, version: 1 }, key()))
      .statusCode,
    422,
  );
  assert.equal(
    (
      await db.query(
        "SELECT * FROM audit_events WHERE event='routing.published'",
      )
    ).rowCount,
    1,
  );
});
