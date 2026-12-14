import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { emailTicket } from "./email.ts";
const path = "/v1/agent/contacts";
const key = () => ({ "idempotency-key": randomUUID() });
test("two backfills preserve legacy authors, verification and same-address contacts across workspaces", async (t) => {
  const { db, call, login } = await staged(t);
  const north = await login("agent"),
    south = await login("agent", "south");
  const customer = await login();
  const email = "requester@north.example";
  const portal = await call(
    "POST",
    "/v1/me/tickets",
    customer,
    { subject: "Example", body: "Initial" },
    key(),
  );
  assert.equal(portal.statusCode, 201);
  const id = await emailTicket(db, email);
  await db.query(
    `INSERT INTO members(workspace_id,email,name,role) SELECT id,$1,'Another requester','requester' FROM workspaces WHERE slug='south'`,
    [email],
  );
  const authors = async () =>
    (
      await db.query(
        "SELECT t.requester_id,m.author_id,m.body FROM messages m JOIN tickets t ON (t.workspace_id,t.id)=(m.workspace_id,m.ticket_id) ORDER BY m.id",
      )
    ).rows;
  const before = await authors();
  // Reconstruct the pre-contact state in this disposable schema.
  await db.query("DELETE FROM contact_channels; DELETE FROM contacts");
  const listing = async (cookie: string) =>
    (await call("GET", path + "?q=" + encodeURIComponent(email), cookie)).json()
      .items;
  await db.query("SELECT backfill_contacts()");
  const first = await listing(north);
  assert.equal(first.length, 2);
  assert.deepEqual(
    first
      .map((x: { channels: { evidence: string }[] }) => x.channels[0].evidence)
      .sort(),
    ["mail", "portal"],
  );
  const linked = first.find((x: { member_id: string }) => x.member_id);
  assert.equal(linked.author_id, linked.member_id);
  const other = await listing(south);
  assert.equal(other.length, 1);
  assert.equal(other[0].channels[0].evidence, null);
  assert.equal(
    (await call("GET", path + "?id=" + linked.id, south)).statusCode,
    404,
  );
  assert.equal((await call("GET", path, customer)).statusCode, 403);
  await db.query("SELECT backfill_contacts()");
  assert.deepEqual(await listing(north), first);
  assert.deepEqual(await listing(south), other);
  assert.deepEqual(await authors(), before);
  const staffTicket = (
    await call("GET", "/v1/agent/tickets/" + id, north)
  ).json();
  assert.notEqual(staffTicket.contact.id, linked.id);
  assert.equal(
    (await call("GET", "/v1/me/tickets/" + id, customer)).statusCode,
    404,
  );
  assert.equal(
    (
      await db.query(
        "SELECT * FROM members WHERE channel IS NOT NULL AND active",
      )
    ).rowCount,
    0,
  );
});
test("standalone contact creation and inbound mail never grant a login, verification cannot be supplied by staff", async (t) => {
  const { db, call, login, mailbox } = await staged(t);
  const agent = await login("agent");
  const value = { action: "create", name: "Lee", email: "lee@north.example" };
  const count = mailbox.length;
  const retry = key();
  const create = () => call("POST", path, agent, value, retry);
  const [one, two] = await Promise.all([create(), create()]);
  assert.equal(one.statusCode, 200);
  assert.deepEqual(one.json(), two.json());
  const { id, version } = one.json();
  assert.equal(
    (await call("POST", path, agent, { ...value, evidence: "mail" }, key()))
      .statusCode,
    400,
  );
  const rename = { action: "rename", id, version, name: "Lee Taylor" };
  assert.equal(
    (await call("POST", path, agent, rename, key())).statusCode,
    200,
  );
  assert.equal(
    (await call("POST", path, agent, rename, key())).statusCode,
    409,
  );
  const mail = await emailTicket(db, value.email);
  await db.query("SELECT backfill_contacts()");
  const { items } = (await call("GET", path + "?q=lee", agent)).json();
  assert.equal(items.length, 2);
  const edited = items.find((p: { id: string }) => p.id === id);
  assert.equal(edited.name, rename.name);
  assert.equal(edited.channels[0].evidence, null);
  assert.equal(edited.member_id, null);
  assert.notEqual(
    (await call("GET", "/v1/agent/tickets/" + mail, agent)).json().contact.id,
    id,
  );
  await call("POST", "/v1/login", "", {
    workspace: "north",
    email: value.email,
  });
  assert.equal(mailbox.length, count);
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE event='contact.created'"))
      .rowCount,
    1,
  );
});
