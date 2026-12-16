import test from "node:test";
import assert from "node:assert/strict";
import { pairDesk, caseStage } from "./case-pair.ts";
import { files } from "./documents.ts";
import { enable } from "./targets.ts";
import { emailTicket } from "./email.ts";

test("preview is read only and shows current participants, clocks and separate file visibility", async (t) => {
  const s = await caseStage(t, { merges: true });
  const { db, call, login } = s;
  const { configure, upload, post } = files(s);
  const { admin, customer, agent, path, first } = await pairDesk(s);
  await enable(s, admin);
  await configure(admin);
  const shared = await upload(customer, "request.txt", Buffer.from("Public"));
  const privateDoc = await upload(agent, "note.txt", Buffer.from("Private"));
  const item = (
    await post("/v1/me/tickets", customer, {
      subject: "Second",
      body: "Issue",
      documents: [shared.id],
    })
  ).json();
  const note = await call(
    "POST",
    path(item.id) + "/notes",
    agent,
    { body: "Staff context", documents: [privateDoc.id] },
    { "if-match": '"1"', "idempotency-key": "private" },
  );
  assert.equal(note.statusCode, 201, note.body);
  const preview = (version = 2, other_version = 1, cookie = agent) =>
    call("POST", path(item.id) + "/merge-preview", cookie, {
      number: first.number,
      version,
      other_version,
    });
  const south = await login("admin", "south");
  const snapshot = async () =>
    (
      await db.query(
        "SELECT (SELECT count(*) FROM receipts) AS commands,(SELECT count(*) FROM audit_events) AS events,(SELECT sum(version) FROM tickets) AS versions",
      )
    ).rows;
  const before = await snapshot();
  const review = await preview();
  assert.equal(review.statusCode, 200, review.body);
  const { duplicate, survivor, blockers } = review.json();
  assert.equal(survivor.id, first.id);
  assert.equal(duplicate.id, item.id);
  assert.equal(duplicate.timers.length, 2);
  assert.equal(duplicate.shared_files, 1);
  assert.equal(duplicate.private_files, 1);
  assert.deepEqual(blockers, []);
  assert.doesNotMatch(review.body, /Staff context|note.txt|request.txt|digest/);
  assert.deepEqual((await preview()).json(), review.json());
  assert.deepEqual(await snapshot(), before);
  assert.equal((await preview(1)).statusCode, 409);
  assert.equal((await preview(2, 2)).statusCode, 409);
  assert.equal((await preview(2, 1, south)).statusCode, 404);
  assert.equal((await preview(2, 1, customer)).statusCode, 403);
  const company = (
    await post("/v1/agent/companies", admin, {
      name: "Example",
      action: "create",
    })
  ).json();
  const owner = (await call("GET", "/v1/me", agent)).json().id;
  await db.query(
    "UPDATE tickets SET company_id=$2,assignee_id=$3 WHERE id=$1",
    [item.id, company.id, owner],
  );
  const incompatible = await preview();
  assert.match(incompatible.body, /Companies differ/);
  assert.match(incompatible.body, /Owners or teams differ/);
  await db.query(
    "UPDATE members SET staff_scope='restricted',allow_outside=true WHERE id=$1",
    [owner],
  );
  assert.equal((await preview()).statusCode, 404);
});
test("different requesters, extra recipients and unresolved mail prevent merging", async (t) => {
  const s = await caseStage(t, { merges: true });
  const { call, db } = s;
  const { path, first, agent } = await pairDesk(s);
  const a = await emailTicket(db);
  const b = await emailTicket(
    db,
    "maya@north.example",
    "Another",
    "<second@north.example>",
  );
  const number = (await db.query("SELECT number FROM tickets WHERE id=$1", [b]))
    .rows[0].number;
  const preview = (n = number, version = 1) =>
    call("POST", path(a) + "/merge-preview", agent, { number: n, version });
  assert.match((await preview(first.number)).body, /Requesters differ/);
  assert.deepEqual((await preview()).json().blockers, []);
  const reply = await call(
    "POST",
    path(a) + "/replies",
    agent,
    { body: "Outgoing" },
    { "idempotency-key": "reply", "if-match": '"1"' },
  );
  assert.equal(reply.statusCode, 201, reply.body);
  const queued = (await preview(number, 2)).json();
  assert.equal(queued.duplicate.deliveries[0].state, "queued");
  assert.match(queued.blockers[0], /outstanding/);
  await db.query("UPDATE mail_outbox SET state='uncertain'");
  await db.query(
    `INSERT INTO mail_participants(workspace_id,message_id,address,kind,position)
 SELECT workspace_id,id,'extra@north.example','cc',1 FROM messages WHERE ticket_id=$1 AND seq=1`,
    [a],
  );
  const review = (await preview(number, 2)).json();
  assert.equal(review.duplicate.deliveries[0].state, "uncertain");
  assert.deepEqual(review.duplicate.copies, ["extra@north.example"]);
  assert.match(review.blockers.join(" "), /Additional participants differ/);
  assert.notEqual(review.fingerprint, queued.fingerprint);
});
