import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { integration } from "./client.ts";
import { files } from "./documents.ts";
import { emailTicket } from "./email.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { localSender } from "../../app/mail/simulator.ts";

const headers = (key: string, v = 1) => ({
  "idempotency-key": key,
  "if-match": '"' + v + '"',
});
test("service notes retain their own private authorship, enforce versions and replay only in scope", async (t) => {
  const s = await staged(t);
  const { request, issue } = integration(s);
  const admin = await s.login("admin"),
    owner = await s.login();
  const { post } = files(s);
  const me = (await s.call("GET", "/v1/me", admin)).json();
  const team = (
    await post("/v1/agent/groups", admin, {
      action: "create",
      name: "Example",
      roster: [{ id: me.id, lead: true }],
    })
  ).json().id;
  const note = (await issue(admin, ["note"], team)).credential;
  const reply = (await issue(admin, ["reply"])).credential;
  const { id } = (
    await post("/v1/me/tickets", owner, { subject: "Test", body: "Story" })
  ).json();
  const path = "tickets/" + id;
  const write = (key = note, body = "Internal", h = headers("one")) =>
    request(key, path + "/notes", "north", { body }, h);
  assert.equal((await write()).statusCode, 404);
  await s.db.query("UPDATE tickets SET group_id=$1", [team]);
  assert.equal((await write(reply)).statusCode, 403);
  assert.equal(
    (
      await request(
        note,
        path + "/proposals",
        "north",
        { body: "Public" },
        headers("reply"),
      )
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await request(
        note,
        path + "/notes",
        "south",
        { body: "Internal" },
        headers("one"),
      )
    ).statusCode,
    401,
  );
  assert.equal(
    (await request(note, path + "/notes", "north", { body: "Internal" }))
      .statusCode,
    428,
  );
  const [one, two] = await Promise.all([write(), write()]);
  assert.equal(one.statusCode, 201, one.body);
  assert.equal(one.json().version, 2);
  assert.deepEqual(one.json(), two.json());
  assert.equal((await write(note, "Edited")).statusCode, 409);
  assert.equal((await write(note, "Internal", headers("two"))).statusCode, 412);
  const timeline = (await s.call("GET", "/v1/agent/" + path, admin)).json();
  assert.equal(timeline.messages.length, 2);
  assert.match(timeline.messages[1].by, /Integration · Local connector/);
  assert.equal(timeline.messages[1].visibility, "private");
  assert.doesNotMatch(
    (await s.call("GET", "/v1/me/" + path, owner)).body,
    /Internal/,
  );
  assert.equal(
    (
      await s.db.query(
        "SELECT * FROM members WHERE service_id IS NOT NULL AND active",
      )
    ).rowCount,
    0,
  );
  await s.db.query("UPDATE tickets SET group_id=NULL");
  assert.equal((await write()).statusCode, 404);
});
test("a proposal alone cannot queue mail and review binds sender, recipient, text and version exactly once", async (t) => {
  const s = await staged(t);
  const { db } = s;
  const { request, issue, manage } = integration(s);
  const admin = await s.login("admin"),
    agent = await s.login("agent");
  const client = await issue(admin, ["reply"]);
  const id = await emailTicket(db);
  const base = "tickets/" + id;
  const path = base + "/proposals",
    body = "Approved text";
  const submit = (data: Record<string, unknown> = { body }) =>
    request(client.credential, path, "north", data, headers("draft"));
  assert.equal(
    (
      await request(
        client.credential,
        base + "/replies",
        "north",
        { body },
        headers("send"),
      )
    ).statusCode,
    404,
  );
  assert.equal((await submit({ body, approve: true })).statusCode, 400);
  const result = await submit();
  assert.equal(result.statusCode, 202, result.body);
  assert.equal(result.json().state, "pending");
  assert.deepEqual((await submit()).json(), result.json());
  assert.equal((await submit({ body: "Other" })).statusCode, 409);
  assert.equal((await db.query("SELECT * FROM mail_outbox")).rowCount, 0);
  const timeline = (await s.call("GET", "/v1/agent/" + base, agent)).json();
  assert.equal(timeline.messages.length, 1);
  const { audience } = timeline.proposals[0];
  const data = { id: result.json().id, action: "approve", body, audience };
  const review = (input = data, actor = agent, version = 1) =>
    s.call(
      "POST",
      "/v1/agent/" + path,
      actor,
      input,
      headers("approve", version),
    );
  assert.equal((await review({ ...data, body: "Changed" })).statusCode, 409);
  assert.equal(
    (
      await review({
        ...data,
        audience: { ...audience, to: "other@north.example" },
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (await review(data, await s.login("admin", "south"))).statusCode,
    404,
  );
  assert.equal((await review(data, agent, 2)).statusCode, 412);
  assert.equal((await review(data, await s.login())).statusCode, 403);
  await db.query(
    "UPDATE members SET channel_address='new@north.example' WHERE id=$1",
    [audience.requester],
  );
  assert.equal((await review()).statusCode, 409);
  await db.query("UPDATE members SET channel_address=$2 WHERE id=$1", [
    audience.requester,
    audience.to,
  ]);
  assert.equal((await db.query("SELECT * FROM mail_outbox")).rowCount, 0);
  const [a, b] = await Promise.all([review(), review()]);
  assert.equal(a.statusCode, 200, a.body);
  assert.deepEqual(a.json(), b.json());
  assert.equal(a.json().state, "approved");
  assert.equal((await review({ ...data, body: "Changed" })).statusCode, 409);
  assert.deepEqual((await submit()).json(), result.json());
  assert.deepEqual(
    (await request(client.credential, path + "/" + data.id)).json(),
    a.json(),
  );
  const jobs = (await db.query("SELECT * FROM mail_outbox")).rows;
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].message_id, a.json().message_id);
  assert.equal(jobs[0].payload.to, audience.to);
  assert.equal(jobs[0].payload.from, audience.from);
  assert.equal(jobs[0].payload.text, body);
  await dispatch(db, localSender(db));
  assert.equal(
    (await db.query("SELECT * FROM mail_outbox WHERE state='accepted'"))
      .rowCount,
    1,
  );
  assert.equal(
    (await manage(admin, { action: "revoke", id: client.id, version: 1 }))
      .statusCode,
    200,
  );
  assert.equal((await review()).statusCode, 404);
  assert.equal((await submit()).statusCode, 401);
});
test("revocation, staff reassignment, decline, expiry and stale ticket prevent new delivery", async (t) => {
  const s = await staged(t);
  const { issue, request, manage } = integration(s);
  const admin = await s.login("admin"),
    agent = await s.login("agent");
  const { id } = (
    await files(s).post("/v1/me/tickets", await s.login(), {
      subject: "Help",
      body: "Issue",
    })
  ).json();
  const base = "tickets/" + id;
  const path = base + "/proposals";
  const client = await issue(admin, ["reply"]);
  const body = "Proposal";
  const draft = async (key: string) => {
    const r = await request(
      client.credential,
      path,
      "north",
      { body },
      headers(key),
    );
    assert.equal(r.statusCode, 202, r.body);
    return r.json().id;
  };
  const first = await draft("first"),
    second = await draft("second"),
    third = await draft("third"),
    fourth = await draft("fourth");
  const { audience } = (await s.call("GET", "/v1/agent/" + base, agent)).json()
    .proposals[0];
  const review = (proposal: string, action = "approve", cookie = agent) =>
    s.call(
      "POST",
      "/v1/agent/" + path,
      cookie,
      { id: proposal, action, body, audience },
      headers(action + proposal),
    );
  assert.equal((await review(first, "decline")).json().state, "declined");
  assert.equal((await review(first)).statusCode, 409);
  await s.db.query(
    "UPDATE service_commands SET created_at=now()-interval '25 hours' WHERE id=$1",
    [second],
  );
  assert.equal((await review(second)).statusCode, 409);
  const actor = (await s.call("GET", "/v1/me", agent)).json();
  await s.db.query("UPDATE members SET staff_scope='restricted' WHERE id=$1", [
    actor.id,
  ]);
  assert.equal((await review(third)).statusCode, 404);
  await s.db.query("UPDATE tickets SET version=version+1 WHERE id=$1", [id]);
  assert.equal((await review(third, "approve", admin)).statusCode, 412);
  assert.equal(
    (await request(client.credential, path + "/" + third)).json().state,
    "stale",
  );
  await manage(admin, { action: "revoke", id: client.id, version: 1 });
  assert.equal((await review(fourth, "approve", admin)).statusCode, 404);
  assert.equal((await s.db.query("SELECT * FROM messages")).rowCount, 1);
});
