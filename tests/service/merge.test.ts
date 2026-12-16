import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { pairDesk, caseStage } from "./case-pair.ts";
import { files } from "./documents.ts";
import { emailTicket } from "./email.ts";
import { mailbox } from "../../app/mail/provider.ts";
import { threadNext } from "../../app/mail/threading.ts";

test("concurrent merges, receipt recovery, privacy, report exclusion and customer replay through an old link", async (t) => {
  const s = await caseStage(t, { merges: true });
  const { call, db } = s,
    { post, configure, upload } = files(s);
  const {
    first: a,
    second: b,
    path,
    customer,
    admin,
    agent,
  } = await pairDesk(s);
  await configure(admin);
  const file = await upload(agent, "staff.txt", Buffer.from("Staff"));
  const note = await call(
    "POST",
    path(a.id) + "/notes",
    agent,
    { body: "Staff only", documents: [file.id] },
    { "if-match": '"1"', "idempotency-key": "note" },
  );
  assert.equal(note.statusCode, 201, note.body);
  const data = { number: b.number, version: 2, other_version: 1 };
  const preview = (
    await call("POST", path(a.id) + "/merge-preview", admin, data)
  ).json();
  const body = {
    ...data,
    reason: "Same incident",
    fingerprint: preview.fingerprint,
  };
  const merge = (key: string, cookie = admin) =>
    post(path(a.id) + "/merge", cookie, body, key);
  assert.equal((await merge("deny", agent)).statusCode, 403);
  assert.equal(
    (await merge("other", await s.login("admin", "south"))).statusCode,
    404,
  );
  assert.equal(
    (
      await post(path(a.id) + "/merge", admin, {
        ...body,
        fingerprint: "0".repeat(64),
      })
    ).statusCode,
    409,
  );
  const results = await Promise.all([merge("one"), merge("two")]);
  assert.deepEqual(
    results.map((x) => x.statusCode).sort(),
    [200, 409],
    results.map((r) => r.body).join(","),
  );
  const key = results[0].statusCode === 200 ? "one" : "two";
  const saved = await merge(key);
  assert.deepEqual(saved.json(), {
    duplicate: a.id,
    survivor: b.id,
    number: b.number,
  });
  const read = async (id: string, cookie = agent) =>
    (await call("GET", path(id), cookie)).json();
  assert.equal((await read(a.id)).status, "closed");
  assert.equal((await read(a.id)).merges[0].id, b.id);
  assert.equal((await read(a.id)).messages[1].documents.length, 1);
  assert.equal((await read(b.id)).messages.length, 1);
  const portal = "/v1/me/tickets/" + a.id;
  const original = await call("GET", portal, customer);
  assert.equal(original.json().merges[0].id, b.id);
  assert.doesNotMatch(original.body, /Same incident|Staff only|staff.txt/);
  const reply = () =>
    post(portal + "/replies", customer, { body: "New evidence" }, "replay");
  const posted = await reply();
  assert.equal(posted.json().id, b.id);
  assert.deepEqual((await reply()).json(), posted.json());
  assert.equal((await read(b.id)).messages.length, 2);
  assert.deepEqual((await merge(key)).json(), saved.json());
  assert.equal((await db.query("SELECT * FROM case_merges")).rowCount, 1);
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE event='case.merged'"))
      .rowCount,
    1,
  );
  assert.equal(
    (await call("GET", "/v1/agent/tickets", admin)).json().counts.all,
    1,
  );
  await post("/v1/admin/reporting", admin, { enabled: true });
  const date = new Date().toISOString().slice(0, 10);
  const report = await call(
    "GET",
    "/v1/agent/reports?from=" + date + "&to=" + date + "&zone=UTC",
    admin,
  );
  assert.equal(report.json().rows[0].volume, 1);
  const who = (await call("GET", "/v1/me", agent)).json().id;
  await db.query("UPDATE tickets SET assignee_id=$2 WHERE id=$1", [b.id, who]);
  await db.query(
    "UPDATE members SET staff_scope='restricted',allow_outside=true WHERE id=$1",
    [who],
  );
  assert.equal((await read(b.id)).merges, null);
  assert.equal((await call("GET", path(a.id), agent)).statusCode, 404);
});
test("preview changes outside ticket versions block commitment and archiving retires survey and pending actions", async (t) => {
  const s = await caseStage(t, { merges: true });
  const { call, db } = s,
    { post } = files(s);
  const { first: a, second: b, path, admin } = await pairDesk(s);
  await post("/v1/admin/surveys", admin, {
    enabled: true,
    revision: 0,
    days: 3,
  });
  await post("/v1/admin/schedule/rules", admin, {
    kind: "close",
    enabled: true,
    hours: 24,
    revision: 0,
  });
  const set = await call(
    "PATCH",
    path(a.id),
    admin,
    { status: "resolved" },
    { "if-match": '"1"', "idempotency-key": "resolve" },
  );
  assert.equal(set.statusCode, 200);
  const data = { number: b.number, version: 2, other_version: 1 };
  const preview = async () =>
    (await call("POST", path(a.id) + "/merge-preview", admin, data)).json();
  const commit = (fingerprint: string) =>
    post(path(a.id) + "/merge", admin, {
      ...data,
      fingerprint,
      reason: "Same case",
    });
  const review = await preview();
  assert.equal(review.duplicate.timers.length, 2);
  await db.query("UPDATE delayed_actions SET due_at=due_at+interval '1 hour'");
  assert.equal((await commit(review.fingerprint)).statusCode, 409);
  assert.equal((await commit((await preview()).fingerprint)).statusCode, 200);
  assert.equal(
    (await db.query("SELECT * FROM surveys WHERE invalidated_at IS NULL"))
      .rowCount,
    0,
  );
  assert.equal(
    (await db.query("SELECT * FROM delayed_actions WHERE state='cancelled'"))
      .rowCount,
    1,
  );
});
test("inbound replies using old or combined mail references land once on the survivor", async (t) => {
  const s = await caseStage(t, { merges: true });
  const { db, call } = s;
  const admin = await s.login("admin");
  const address = "maya@north.example";
  const a = await emailTicket(db),
    b = await emailTicket(db, address, "Other", "<two@north.example>");
  const path = "/v1/agent/tickets/" + a;
  const data = { number: 2, version: 1, other_version: 1 };
  const { fingerprint } = (
    await call("POST", path + "/merge-preview", admin, data)
  ).json();
  const done = await files(s).post(path + "/merge", admin, {
    ...data,
    fingerprint,
    reason: "Follow up",
  });
  assert.equal(done.statusCode, 200, done.body);
  async function inbound(label: string, references: string, sender = address) {
    const content = {
      address: sender,
      subject: "Re: Invoice #1",
      text: "Follow up",
      headers: [
        { name: "message-id", value: "<" + label + "@north.example>" },
        { name: "references", value: references },
      ],
    };
    await db.query(
      `INSERT INTO inbound_mail(workspace_id,account,provider_id,mailbox,state,content)
 SELECT id,'local',$1,$2,'ready',$3 FROM workspaces WHERE slug='north'`,
      [randomUUID(), mailbox, content],
    );
    return threadNext(db);
  }
  assert.equal((await inbound("next", "<one@north.example>"))?.ticketId, b);
  assert.equal(
    (await inbound("next", "<one@north.example>"))?.reason,
    "duplicate",
  );
  assert.equal(
    (await inbound("both", "<one@north.example> <next@north.example>"))
      ?.ticketId,
    b,
  );
  assert.equal((await inbound("recent", "<next@north.example>"))?.ticketId, b);
  assert.equal(
    (await inbound("foreign", "<one@north.example>", "other@north.example"))
      ?.state,
    "held",
  );
  assert.equal(
    (await db.query("SELECT * FROM messages WHERE ticket_id=$1", [b])).rowCount,
    4,
  );
});
