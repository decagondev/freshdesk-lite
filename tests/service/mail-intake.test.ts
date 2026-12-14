import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { staged } from "./session.ts";
import { inbound } from "./mailbox-fixture.ts";
import { mailbox } from "../../app/mail/provider.ts";
import { fetchNext, localReader } from "../../app/mail/inbound.ts";
import { threadNext } from "../../app/mail/threading.ts";
import { dispatchNotice } from "../../app/notifications.ts";
const golden = JSON.parse(readFileSync("evals/mail-intake.json", "utf8"));
test("vacation, report and ambiguous fixtures cannot start an acknowledgement loop on replay", async (t) => {
  const s = await staged(t);
  const { db, call, login } = s;
  await db.query("UPDATE workspaces SET customer_updates=true");
  for (const fixture of golden.cases) {
    const mail = await inbound(s, mailbox, fixture);
    assert.equal((await mail.emit()).statusCode, 202);
    const fetched = await fetchNext(db, localReader(db));
    const result = fetched?.state === "ready" ? await threadNext(db) : fetched;
    assert.equal(result?.reason, fixture.expected, JSON.stringify(fixture));
    assert.equal(
      result?.state,
      fixture.expected === "automated" ? "ignored" : "held",
    );
    await mail.emit();
    assert.equal(await fetchNext(db, localReader(db)), null);
  }
  const admin = await login("admin");
  const held = (await call("GET", "/v1/admin/mail", admin)).json().items;
  assert.equal(
    held.length,
    golden.cases.filter((r: { expected: string }) => r.expected !== "automated")
      .length,
  );
  assert.equal(
    (await call("GET", "/v1/admin/mail", await login("admin", "south"))).json()
      .held,
    0,
  );
  const res = await call(
    "POST",
    "/v1/admin/mail/" + held[0].id + "/review",
    admin,
    { action: "new", reason: "test" },
    { "idempotency-key": "release" },
  );
  assert.equal(res.statusCode, 409);
  for (const table of [
    "tickets",
    "mail_outbox",
    "notification_events",
    "mail_suppression",
  ])
    assert.equal((await db.query("SELECT 1 FROM " + table)).rowCount, 0);
  const normal = await inbound(s, mailbox, { headers: ["Auto-Submitted: no"] });
  assert.equal((await normal.process())?.state, "processed");
  assert.equal((await dispatchNotice(db))?.state, "accepted");
  assert.match(
    (await db.query("SELECT raw FROM simulated_deliveries")).rows[0].raw,
    /Auto-Submitted: auto-generated/,
  );
});
test("rolling admissions share aliases, isolate workspaces and recover at the boundary under concurrent workers", async (t) => {
  const s = await staged(t);
  const { db, call, login } = s;
  const box = "sales@north.example",
    alias = "questions@north.example",
    south = "help@south.example";
  for (const [address, workspace, aliases] of [
    [box, "north", [alias]],
    [south, "south", []],
  ] as const) {
    const r = await call(
      "POST",
      "/v1/admin/mailboxes",
      await login("admin", workspace),
      { action: "register", address, sender: address, group_id: null, aliases },
      { "idempotency-key": "box" },
    );
    assert.equal(r.statusCode, 200, r.body);
  }
  let time = Date.parse("2031-02-01T00:00:00Z");
  const clock = () => new Date(time);
  const ready = async (destination = box, from?: string, id?: string) => {
    const mail = await inbound(s, destination, { from, id });
    await mail.emit();
    assert.equal((await fetchNext(db, localReader(db)))?.state, "ready");
    return mail;
  };
  const first = await ready();
  await threadNext(db, clock);
  await ready(alias, undefined, first.internetId);
  assert.equal((await threadNext(db, clock))?.reason, "duplicate");
  for (let i = 1; i < golden.limit - 1; i++) {
    await ready(i % 2 ? alias : box);
    assert.equal((await threadNext(db, clock))?.state, "processed");
  }
  await ready();
  await ready(alias);
  const results = await Promise.all([
    threadNext(db, clock),
    threadNext(db, clock),
  ]);
  assert.deepEqual(results.map((x) => x?.reason).sort(), [
    "new",
    "sender_burst",
  ]);
  for (const [target, sender] of [
    [mailbox, undefined],
    [south, undefined],
    [box, "other@local.example"],
  ] as const) {
    await ready(target, sender);
    assert.equal((await threadNext(db, clock))?.state, "processed");
  }
  time += golden.windowMs - 1;
  const held = await ready(alias);
  assert.equal((await threadNext(db, clock))?.reason, "sender_burst");
  time++;
  await held.emit();
  assert.equal(await fetchNext(db, localReader(db)), null);
  await ready();
  assert.equal((await threadNext(db, clock))?.state, "processed");
  assert.equal(
    (
      await db.query(
        "SELECT 1 FROM inbound_mail WHERE reason='sender_burst' AND state='held' AND ticket_id IS NULL AND admitted_at IS NULL",
      )
    ).rowCount,
    2,
  );
});
