import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { mailbox } from "../../app/mail/provider.ts";
import { signature } from "../../app/mail/events.ts";
import { fetchNext, localReader } from "../../app/mail/inbound.ts";

async function fixture(t: TestContext) {
  const { app, db, localMailKey, records } = await staged(t);
  async function emit(
    eventId = "one",
    providerId = "a",
    recipient = mailbox,
    modified = false,
  ) {
    const payload = JSON.stringify({
      account: "local",
      eventId,
      providerId,
      recipient,
    });
    const response = await app.inject({
      method: "POST",
      url: "/v1/local/inbound",
      payload: payload + (modified ? " " : ""),
      headers: {
        "content-type": "application/json",
        "x-local-signature": signature(localMailKey, Buffer.from(payload)),
      },
    });
    return response.statusCode;
  }
  const read = async () =>
    (await db.query("SELECT * FROM inbound_mail ORDER BY provider_id")).rows;
  const store = async (
    providerId = "a",
    raw = "From: maya@north.example\r\nSubject: Hello\r\nMessage-ID: <a@north.example>\r\n\r\nSynthetic content",
    recipient = mailbox,
  ) => {
    await db.query(
      "INSERT INTO simulated_provider_mail(provider_id,payload) VALUES($1,$2)",
      [
        providerId,
        {
          providerId,
          raw,
          recipient,
          evidence: {
            verifiedAddress: "maya@north.example",
            aligned: true,
            forwarded: false,
          },
        },
      ],
    );
  };
  return { db, emit, read, store, records };
}
test("verified receipt and fetch resume are durable and safe to replay", async (t) => {
  const { db, emit, read, store, records } = await fixture(t);
  assert.equal(await emit("one", "a", mailbox, true), 403);
  assert.equal(await emit("outside", "other", "other@north.example"), 202);
  assert.deepEqual(await read(), []);
  await db.query(
    "ALTER TABLE inbound_mail ADD CONSTRAINT fail_fixture CHECK (provider_id<>'a')",
  );
  assert.equal(await emit(), 500);
  assert.equal(
    (await db.query("SELECT * FROM mail_events WHERE event_id='one'")).rowCount,
    0,
  );
  await db.query("ALTER TABLE inbound_mail DROP CONSTRAINT fail_fixture");
  assert.deepEqual(
    await Promise.all([emit(), emit(), emit("two")]),
    [202, 202, 202],
  );
  assert.equal((await db.query("SELECT * FROM mail_events")).rowCount, 3);
  assert.equal((await read()).length, 1);
  const job = await fetchNext(db, { fetch: () => new Promise(() => {}) }, 15);
  assert.equal(job?.reason, "fetch_failed");
  assert.equal(await fetchNext(db, localReader(db)), null);
  await store();
  await db.query("UPDATE inbound_mail SET next_attempt=now()");
  const results = await Promise.all([
    fetchNext(db, localReader(db)),
    fetchNext(db, localReader(db)),
  ]);
  assert.equal(results.filter((j) => j?.state === "ready").length, 1);
  const [row] = await read();
  assert.equal(row.attempts, 2);
  assert.equal(row.content.text, "Synthetic content");
  assert.deepEqual(row.content.headers, [
    { name: "message-id", value: "<a@north.example>" },
  ]);
  assert.doesNotMatch(JSON.stringify(records), /Synthetic content|maya@/);
  assert.equal((await db.query("SELECT * FROM tickets")).rowCount, 0);
});
test("route disagreement, unsupported parts and repeated failures are held", async (t) => {
  const { db, emit, read, store } = await fixture(t);
  await emit();
  await emit("two", "b");
  await emit("three", "c");
  await store("a", undefined, "outside@north.example");
  await store(
    "b",
    "From: maya@north.example\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment\r\n\r\nExample",
  );
  for (let i = 0; i < 5; i++) {
    await db.query(
      "UPDATE inbound_mail SET next_attempt=now() WHERE state='queued'",
    );
    await fetchNext(db, localReader(db));
  }
  assert.deepEqual(
    (await read()).map((x) => [x.state, x.reason, x.content]),
    [
      ["held", "route_mismatch", null],
      ["held", "unsupported_content", null],
      ["held", "fetch_failed", null],
    ],
  );
  assert.equal(await fetchNext(db, localReader(db)), null);
});
