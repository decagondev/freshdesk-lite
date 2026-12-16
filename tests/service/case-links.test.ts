import test from "node:test";
import assert from "node:assert/strict";
import { pairDesk, caseStage } from "./case-pair.ts";
import { files } from "./documents.ts";
test("reverse requests converge, cycles are direct only and stale removal cannot cut a newer link", async (t) => {
  const s = await caseStage(t, { links: true }),
    { post } = files(s);
  const {
    first: a,
    second: b,
    create,
    links,
    connect,
    path,
    agent,
    customer,
  } = await pairDesk(s);
  const c = await create("Third");
  assert.equal((await connect(a.id, a.number)).statusCode, 422);
  assert.equal((await connect(a.id, b.number, "empty", " ")).statusCode, 400);
  const [left, right] = await Promise.all([
    connect(a.id, b.number, "ab"),
    connect(b.id, a.number),
  ]);
  assert.equal(left.statusCode, 200, left.body);
  assert.deepEqual(left.json(), right.json());
  const reference = left.json().reference;
  assert.deepEqual((await connect(a.id, b.number, "ab")).json(), left.json());
  assert.equal(
    (await connect(a.id, b.number, "other", "Different")).statusCode,
    409,
  );
  await connect(b.id, c.number);
  const read = async (id: string) => (await links(id)).json().links;
  assert.equal((await read(a.id)).length, 1);
  assert.equal((await read(b.id))[0].reference, reference);
  await connect(c.id, a.number);
  for (const item of [a, b, c]) assert.equal((await read(item.id)).length, 2);
  const remove = (key: string) =>
    post(
      path(b.id) + "/links",
      agent,
      {
        action: "unlink",
        number: a.number,
        reference,
        reason: "Separate causes",
      },
      key,
    );
  assert.equal((await remove("once")).json().linked, false);
  assert.equal((await remove("once")).json().linked, false);
  assert.equal((await read(a.id)).length, 1);
  const next = (await connect(a.id, b.number)).json();
  assert.notEqual(next.reference, reference);
  assert.equal((await remove("old")).statusCode, 409);
  assert.equal((await read(b.id))[0].reference, next.reference);
  assert.equal(
    (await s.db.query("SELECT * FROM audit_events WHERE event='case.linked'"))
      .rowCount,
    4,
  );
  assert.equal(
    (
      await s.db.query(
        "SELECT * FROM case_links WHERE removal_reason='Separate causes'",
      )
    ).rowCount,
    1,
  );
  assert.equal((await links(a.id, customer)).statusCode, 403);
  for (const view of [
    await s.call("GET", path(a.id), agent),
    await s.call("GET", "/v1/me/tickets/" + a.id, customer),
  ]) {
    assert.doesNotMatch(view.body, /Companion case|Same failure/);
  }
});
test("both sides must remain visible for reads, mutations and receipt replay", async (t) => {
  const s = await caseStage(t, { links: true });
  const {
    first: a,
    second: b,
    agent,
    admin,
    links,
    connect,
  } = await pairDesk(s);
  const other = await s.login("admin", "south");
  const retry = () => connect(a.id, b.number, "pair");
  assert.equal((await retry()).statusCode, 200);
  assert.equal((await links(a.id, other)).statusCode, 404);
  assert.equal(
    (await connect(a.id, b.number, "foreign", "Reason", other)).statusCode,
    404,
  );
  const who = (await s.call("GET", "/v1/me", agent)).json().id;
  const team = (
    await files(s).post("/v1/agent/groups", admin, {
      action: "create",
      name: "First",
      roster: [{ id: who, lead: true }],
    })
  ).json().id;
  await s.db.query(
    "UPDATE members SET staff_scope='lead',allow_unassigned=true WHERE id=$1",
    [who],
  );
  for (const [visible, hidden] of [
    [a, b],
    [b, a],
  ]) {
    await s.db.query(
      "UPDATE tickets SET group_id=CASE WHEN id=$1 THEN $2::uuid END",
      [visible.id, team],
    );
    assert.deepEqual((await links(visible.id)).json(), { links: [] });
    assert.equal((await links(hidden.id)).statusCode, 404);
    assert.equal((await retry()).statusCode, 404);
    assert.equal((await connect(visible.id, hidden.number)).statusCode, 404);
    assert.equal((await links(visible.id, admin)).json().links.length, 1);
  }
  await s.db.query("UPDATE tickets SET group_id=$1", [team]);
  assert.equal((await retry()).statusCode, 200);
});
