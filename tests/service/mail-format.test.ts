import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { inbound } from "./mailbox-fixture.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { localSender } from "../../app/mail/simulator.ts";
import { mailbox, parseMail } from "../../app/mail/provider.ts";
import { recordFeedback } from "../../app/mail/feedback.ts";

const golden = JSON.parse(readFileSync("evals/mail-format.json", "utf8"));
test("MIME alternatives only quote approved public history available to the envelope recipient", async (t) => {
  const s = await staged(t);
  const { db, login, call } = s;
  const staff = await login("agent");
  const customer = "owner@north.example",
    added = "new@north.example",
    later = "later@north.example";
  const incoming = await inbound(s, mailbox, {
    text: golden.history,
    from: customer,
    headers: ["Cc: " + added],
  });
  const ticket = (await incoming.process())!.ticketId;
  const path = "/v1/agent/tickets/" + ticket;
  const original = (await call("GET", path, staff)).json().messages[0].id;
  const write = (
    route: string,
    version: number,
    input: Record<string, unknown>,
    actor = staff,
    key: string = randomUUID(),
  ) =>
    call("POST", path + "/" + route, actor, input, {
      "if-match": '"' + version + '"',
      "idempotency-key": key,
    });
  const note = await write("notes", 1, { body: "INTERNAL ONLY" });
  const input = { body: golden.reply, cc: [added], quote: original };
  assert.equal(
    (await write("audience", 2, input, await login("agent", "south")))
      .statusCode,
    404,
  );
  assert.equal(
    (await write("audience", 2, { ...input, quote: note.json().message_id }))
      .statusCode,
    409,
  );
  assert.equal(
    (await write("replies", 2, { body: golden.reply, quote: original }))
      .statusCode,
    400,
  );
  const preview = (await write("audience", 2, input)).json();
  assert.deepEqual(preview.quotation, {
    body: golden.history,
    recipients: [customer],
  });
  const { approval } = preview;
  assert.equal(
    (
      await write("replies", 2, {
        body: input.body,
        approval: { ...approval, quote: undefined },
      })
    ).statusCode,
    409,
  );
  const send = () =>
    write("replies", 2, { body: input.body, approval }, staff, "approved");
  const reply = await send();
  assert.equal(reply.statusCode, 201, reply.body);
  assert.deepEqual((await send()).json(), reply.json());
  const provider = localSender(db);
  while (await dispatch(db, provider)) {}
  const deliveries = async (id: string) =>
    (
      await db.query(
        "SELECT d.raw,d.payload,o.provider_id FROM simulated_deliveries d JOIN mail_outbox o ON o.id::text=d.send_key WHERE o.message_id=$1 ORDER BY o.copy_index",
        [id],
      )
    ).rows;
  const first = await deliveries(reply.json().message_id);
  assert.equal(first.length, 2);
  const next = {
    body: "One more",
    cc: [added, later],
    quote: reply.json().message_id,
  };
  assert.equal((await write("audience", 3, next)).statusCode, 409);
  for (const row of first) {
    const own = row.payload.to === customer;
    assert.match(row.raw, /multipart\/alternative/);
    const mime = await parseMail(row.raw);
    assert.equal(
      mime.text?.replaceAll("\r\n", "\n").trimEnd(),
      own ? golden.plain : golden.reply,
    );
    assert.equal(mime.html?.trimEnd(), own ? golden.html : golden.newCopyHtml);
    assert.doesNotMatch(String(mime.html), /<script|<img|INTERNAL ONLY/i);
    assert.doesNotMatch(String(mime.text), /INTERNAL ONLY/);
    await recordFeedback(
      db,
      {
        eventId: randomUUID(),
        providerId: row.provider_id,
        recipient: row.payload.to,
        outcome: "delivered",
      },
      randomUUID(),
    );
  }
  const review = (await write("audience", 3, next)).json();
  assert.deepEqual(review.quotation.recipients, [customer, added]);
  await recordFeedback(
    db,
    {
      eventId: randomUUID(),
      providerId: first[1].provider_id,
      recipient: added,
      outcome: "bounce",
    },
    randomUUID(),
  );
  assert.equal(
    (await write("replies", 3, { body: next.body, approval: review.approval }))
      .statusCode,
    409,
  );
  const refreshed = (await write("audience", 3, next)).json();
  assert.deepEqual(refreshed.quotation.recipients, [customer]);
  const sent = await write("replies", 3, {
    body: next.body,
    approval: refreshed.approval,
  });
  assert.equal(sent.statusCode, 201, sent.body);
  while (await dispatch(db, provider)) {}
  const second = await deliveries(sent.json().message_id);
  assert.equal(second.length, 2);
  for (const row of second) {
    const mime = await parseMail(row.raw);
    assert.equal(mime.text?.includes("Hello"), row.payload.to !== later);
    assert.doesNotMatch(String(mime.html), /Prior|INTERNAL ONLY/);
  }
});
