import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
test("portal documents link atomically and each grant use rechecks scope and visibility", async (t) => {
  const s = await staged(t);
  const { call, db, login } = s;
  const { post, configure, upload } = files(s);
  const owner = await login(),
    agent = await login("agent"),
    admin = await login("admin"),
    south = await login("admin", "south");
  const staff = (await call("GET", "/v1/me", agent)).json().id;
  const supervisor = (await call("GET", "/v1/me", admin)).json().id;
  await configure(admin);
  const a = await upload(owner, "invoice.txt", Buffer.from("Statement"));
  const b = await upload(owner, "status.txt", Buffer.from("Active"));
  const bad = await upload(owner, "bad.txt", Buffer.from("SIMULATED-REJECT"));
  const note = await upload(agent, "staff.txt", Buffer.from("INTERNAL"));
  const create = (documents: string[], key = "create") =>
    post(
      "/v1/me/tickets",
      owner,
      { body: "Files", subject: "Account", documents },
      key,
    );
  assert.equal((await create([a.id, bad.id])).statusCode, 422);
  assert.equal((await create([a.id, note.id])).statusCode, 422);
  assert.equal((await create([a.id, a.id])).statusCode, 400);
  assert.equal((await db.query("SELECT * FROM tickets")).rowCount, 0);
  const result = await create([a.id, b.id]);
  assert.equal(result.statusCode, 201, result.body);
  const { id } = result.json();
  assert.deepEqual((await create([a.id, b.id])).json(), result.json());
  assert.equal((await create([a.id], "new")).statusCode, 422);
  const path = "/v1/agent/tickets/" + id;
  const portal = "/v1/me/tickets/" + id;
  const write = () =>
    call(
      "POST",
      path + "/notes",
      agent,
      { body: "Internal", documents: [note.id] },
      { "if-match": '"1"', "idempotency-key": "note" },
    );
  assert.equal((await write()).statusCode, 201);
  const timeline = await call("GET", portal, owner);
  assert.equal(timeline.json().messages[0].documents.length, 2);
  assert.doesNotMatch(timeline.body, /staff.txt|digest|private_objects/);
  const base = "/v1/documents/";
  const grant = (object: string, actor: string) =>
    post(base + object + "/grant", actor, {});
  assert.equal((await grant(note.id, owner)).statusCode, 404);
  assert.equal((await grant(a.id, south)).statusCode, 404);
  const staffLink = base + (await grant(note.id, agent)).json().grant_id;
  const publicLink = base + (await grant(a.id, owner)).json().grant_id;
  const read = (url: string, cookie: string) => call("GET", url, cookie);
  assert.equal((await read(publicLink, owner)).body, "Statement");
  assert.equal((await read(publicLink, agent)).statusCode, 404);
  assert.equal((await read(staffLink, owner)).statusCode, 404);
  assert.equal((await read(staffLink, agent)).body, "INTERNAL");
  const group = async (name: string, include: boolean) => {
    const roster = [{ id: supervisor, lead: true }];
    if (include) roster.push({ id: staff, lead: false });
    return (
      await post("/v1/agent/groups", admin, { action: "create", name, roster })
    ).json().id;
  };
  const team = await group("First", true),
    other = await group("Other", false);
  const route = async (group: string, version: number) => {
    const r = await call(
      "PATCH",
      path,
      admin,
      { group_id: group },
      { "if-match": '"' + version + '"', "idempotency-key": "move" + version },
    );
    assert.equal(r.statusCode, 200, r.body);
  };
  await route(team, 2);
  assert.equal(
    (
      await post("/v1/admin/staff-access", admin, {
        id: staff,
        scope: "restricted",
        version: 1,
        unassigned: true,
        outside: false,
      })
    ).statusCode,
    200,
  );
  assert.equal((await read(staffLink, agent)).body, "INTERNAL");
  await route(other, 3);
  assert.equal((await read(staffLink, agent)).statusCode, 404);
  assert.equal((await write()).statusCode, 404);
  await route(team, 4);
  const another = base + (await grant(a.id, agent)).json().grant_id;
  assert.equal((await read(another, agent)).body, "Statement");
  await db.query("DELETE FROM group_members WHERE member_id=$1", [staff]);
  assert.equal((await read(another, agent)).statusCode, 404);
  assert.equal((await grant(a.id, agent)).statusCode, 404);
  await db.query("UPDATE members SET active=false WHERE id=$1", [staff]);
  assert.equal((await read(staffLink, agent)).statusCode, 401);
  await db.query(
    "UPDATE document_grants SET expires_at=now()-interval '1 second'",
  );
  assert.equal((await read(publicLink, owner)).statusCode, 404);
  const active = base + (await grant(b.id, owner)).json().grant_id;
  await configure(admin, "off");
  assert.equal((await read(active, owner)).statusCode, 404);
  assert.doesNotMatch((await call("GET", portal, owner)).body, /invoice.txt/);
  await configure(admin);
  const follow = await upload(owner, "follow.txt", Buffer.from("Next"));
  await db.query("UPDATE tickets SET status='closed' WHERE id=$1", [id]);
  const linked = await post(portal + "/replies", owner, {
    body: "Next",
    documents: [follow.id],
  });
  assert.equal(linked.statusCode, 201, linked.body);
  assert.notEqual(linked.json().id, id);
  assert.match(
    (await read("/v1/me/tickets/" + linked.json().id, owner)).body,
    /follow.txt/,
  );
});
