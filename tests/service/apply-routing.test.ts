import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { emailTicket } from "./email.ts";
import { mailbox } from "../../app/mail/provider.ts";
import { threadNext } from "../../app/mail/threading.ts";
import { routeNew } from "../../app/apply-routing.ts";
import { tx } from "../../app/database.ts";

const key = () => ({ "idempotency-key": randomUUID() });
const path = "/v1/admin/routing";
test("portal creation records one private decision and replays preserve manual reassignment", async (t) => {
  const { db, call, login } = await staged(t);
  const admin = await login("admin"),
    requester = await login(),
    agent = await login("agent");
  const staff = async (role: string) =>
    (
      await db.query("SELECT id FROM members WHERE email=$1", [
        role + "@north.example",
      ])
    ).rows[0].id;
  const assignee = await staff("agent");
  const rule = {
    enabled: true,
    name: "Internal billing",
    contains: "invoice",
    mailbox: null,
    priority: "high",
    assignee,
  };
  const config = {
    enabled: true,
    rules: [{ ...rule, mailbox, priority: "urgent" }, rule],
  };
  const sample = { mailbox: null, subject: "Invoice pending" };
  const preview = (
    await call("POST", path + "/preview", admin, { sample, config })
  ).json();
  assert.equal(preview.position, 2);
  assert.equal(
    (await call("POST", path, admin, { version: 0, config }, key())).statusCode,
    200,
  );
  const body = { subject: sample.subject, body: "Question" };
  const retry = key();
  const create = async (headers = key()) =>
    (await call("POST", "/v1/me/tickets", requester, body, headers)).json();
  const ticket = await create(retry);
  const url = "/v1/agent/tickets/" + ticket.id;
  const read = async (id = ticket.id) =>
    (await call("GET", "/v1/agent/tickets/" + id, admin)).json();
  const first = await read();
  assert.equal(first.version, 1);
  assert.equal(first.priority, preview.action.priority);
  assert.equal(first.assignee_id, preview.action.assignee);
  assert.deepEqual(first.routing, {
    version: 1,
    position: 2,
    name: rule.name,
    reason: "matched",
    priority: "high",
    assignee_id: assignee,
    assignee: "Alex",
  });
  assert.equal(first.changes, null);
  assert.equal(
    (await call("GET", "/v1/me/tickets/" + ticket.id, requester)).body.includes(
      "Internal billing",
    ),
    false,
  );
  assert.equal(
    (await call("GET", url, await login("agent", "south"))).statusCode,
    404,
  );
  const other = await staff("admin");
  assert.equal(
    (
      await call(
        "PATCH",
        url,
        agent,
        { assignee_id: other, priority: "low" },
        { ...key(), "if-match": '"1"' },
      )
    ).statusCode,
    200,
  );
  assert.equal(
    (
      await call(
        "POST",
        path,
        admin,
        { version: 1, config: { enabled: false, rules: [] } },
        key(),
      )
    ).statusCode,
    200,
  );
  assert.deepEqual(await create(retry), ticket);
  await tx(db, (c) => routeNew(c, first.workspace_id, ticket.id));
  const changed = await read();
  assert.equal(changed.version, 2);
  assert.equal(changed.assignee_id, other);
  assert.equal(changed.priority, "low");
  assert.deepEqual(changed.routing, first.routing);
  const manual = await read((await create()).id);
  assert.equal(manual.routing.reason, "disabled");
  assert.equal(manual.routing.version, 2);
  assert.equal(manual.assignee_id, null);
  assert.equal(manual.priority, "normal");
  assert.equal((await db.query("SELECT * FROM routing_decisions")).rowCount, 2);
  assert.equal((await db.query("SELECT * FROM messages")).rowCount, 2);
});
test("mailbox decision matches preview and holds inactive owners without falling through or sending", async (t) => {
  const { db, call, login } = await staged(t);
  const admin = await login("admin");
  const {
    rows: [person],
  } = await db.query(
    "SELECT id FROM members WHERE email='agent@north.example'",
  );
  const rule = {
    enabled: true,
    name: "Billing",
    contains: "invoice",
    mailbox,
    priority: "urgent",
    assignee: person.id,
  };
  const config = {
    enabled: true,
    rules: [rule, { ...rule, priority: "low", assignee: null }],
  };
  const sample = { mailbox, subject: "Invoice" };
  const preview = (
    await call("POST", path + "/preview", admin, { sample, config })
  ).json();
  assert.equal(
    (await call("POST", path, admin, { version: 0, config }, key())).statusCode,
    200,
  );
  const read = async (id: string) =>
    (await call("GET", "/v1/agent/tickets/" + id, admin)).json();
  const id = await emailTicket(db);
  const ticket = await read(id);
  assert.equal(ticket.assignee_id, preview.action.assignee);
  assert.equal(ticket.priority, preview.action.priority);
  assert.equal(ticket.routing.position, 1);
  await db.query("UPDATE members SET active=false WHERE id=$1", [person.id]);
  await db.query(
    "INSERT INTO inbound_mail(workspace_id,account,provider_id,mailbox,state,content) SELECT workspace_id,account,$1,mailbox,'ready',content FROM inbound_mail",
    [randomUUID()],
  );
  assert.equal((await threadNext(db))?.reason, "duplicate");
  const held = await read(
    await emailTicket(db, undefined, "Invoice", "<other@north.example>"),
  );
  assert.equal(held.assignee_id, null);
  assert.equal(held.routing.reason, "inactive_target");
  assert.equal(held.priority, "urgent");
  const unmatched = await read(
    await emailTicket(db, undefined, "Refund", "<third@north.example>"),
  );
  assert.equal(unmatched.routing.reason, "no_match");
  assert.equal(unmatched.priority, "normal");
  assert.equal((await db.query("SELECT * FROM routing_decisions")).rowCount, 3);
  assert.equal((await db.query("SELECT * FROM messages")).rowCount, 3);
  assert.equal((await db.query("SELECT * FROM mail_outbox")).rowCount, 0);
});
