import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mailbox } from "../../app/mail/provider.ts";
import { staged } from "./session.ts";
import { inbound } from "./mailbox-fixture.ts";
import { fetchNext, localReader } from "../../app/mail/inbound.ts";

const samples = JSON.parse(
  readFileSync("evals/mail-participants.json", "utf8"),
);
test("To and CC are per-message staff context and confer no authorship or access", async (t) => {
  const s = await staged(t);
  const { db, call, login } = s;
  const admin = await login("admin"),
    agent = await login("agent"),
    other = await login("agent", "south"),
    portal = await login();
  const address = "team@desk.example";
  await call(
    "POST",
    "/v1/admin/mailboxes",
    admin,
    {
      address,
      aliases: [],
      group_id: null,
      sender: address,
      action: "register",
    },
    { "idempotency-key": "team" },
  );
  const first = await inbound(s, mailbox, samples[0]);
  const ticket = (await first.process())?.ticketId;
  assert.ok(ticket);
  const path = "/v1/agent/tickets/" + ticket;
  const staff = async () => (await call("GET", path, agent)).json();
  assert.deepEqual(
    (await staff()).messages[0].participants,
    samples[0].expected,
  );
  assert.equal((await call("GET", path, other)).statusCode, 404);
  assert.equal(
    (await call("GET", "/v1/me/tickets/" + ticket, portal)).statusCode,
    404,
  );
  assert.equal(
    (
      await db.query(
        "SELECT 1 FROM members WHERE channel_address IN ('rowan@local.example','lee@local.example')",
      )
    ).rowCount,
    0,
  );
  const copy = await inbound(s, mailbox, {
    ...samples[0],
    id: first.internetId,
  });
  assert.equal((await copy.process())?.reason, "duplicate");
  const changed = await inbound(s, mailbox, {
    ...samples[2],
    id: first.internetId,
  });
  assert.equal((await changed.process())?.reason, "id_conflict");
  const thread = "In-Reply-To: " + first.internetId;
  for (const sample of samples.slice(1)) {
    const next = await inbound(s, mailbox, {
      ...sample,
      headers: [...sample.headers, thread],
    });
    assert.equal((await next.process())?.ticketId, ticket);
  }
  const result = await staff();
  assert.deepEqual(
    result.messages.map((m: { participants: unknown }) => m.participants ?? []),
    samples.map((s: { expected: unknown }) => s.expected),
  );
  assert.doesNotMatch(JSON.stringify(result), /invisible@/);
  assert.equal((await db.query("SELECT 1 FROM mail_participants")).rowCount, 4);
  const from = "lee@local.example";
  const unverified = await inbound(s, mailbox, {
    from,
    verified: false,
    headers: [thread],
  });
  await unverified.emit();
  assert.equal((await fetchNext(db, localReader(db)))?.reason, "sender_review");
  assert.equal(
    (await (await inbound(s, mailbox, { from, headers: [thread] })).process())
      ?.reason,
    "uncertain_thread",
  );
  assert.equal((await staff()).messages.length, 3);
  assert.equal((await db.query("SELECT 1 FROM mail_outbox")).rowCount, 0);
  const list = Array.from(
    { length: 21 },
    (_, n) => "guest" + n + "@local.example",
  );
  const boundary = await inbound(s, mailbox, {
    headers: ["Cc: " + list.slice(0, 20).join(",")],
  });
  assert.equal((await boundary.process())?.reason, "new");
  const tooMany = await inbound(s, mailbox, {
    headers: ["Cc: " + list.join(",")],
  });
  await tooMany.emit();
  assert.equal(
    (await fetchNext(db, localReader(db)))?.reason,
    "participant_limit",
  );
  assert.equal(
    (await db.query("SELECT 1 FROM mail_participants")).rowCount,
    24,
  );
});
