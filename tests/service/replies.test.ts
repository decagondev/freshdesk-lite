import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";

const headers = (version = 1) => ({
  "if-match": '"' + version + '"',
  "idempotency-key": randomUUID(),
});
async function conversation(t: TestContext) {
  const stage = await staged(t);
  const { call, login } = stage;
  const person = await login();
  const staff = await login("agent");
  const url = "/v1/me/tickets";
  const { id } = (
    await call(
      "POST",
      url,
      person,
      { subject: "Question", body: "My question" },
      headers(),
    )
  ).json();
  return {
    ...stage,
    person,
    staff,
    id,
    portal: url + "/" + id,
    agent: "/v1/agent/tickets/" + id,
  };
}

test("private changes are invisible to the customer, including timestamps", async (t) => {
  const { call, login, person, staff, portal, agent, records } =
    await conversation(t);
  const before = await call("GET", portal, person);
  assert.equal(before.statusCode, 200);
  const key = headers();
  const note = () =>
    call("POST", agent + "/notes", staff, { body: "PRIVATE_MARKER" }, key);
  assert.equal((await note()).statusCode, 201);
  assert.equal((await note()).statusCode, 201);
  assert.deepEqual((await call("GET", portal, person)).json(), before.json());
  assert.equal(
    (
      await call(
        "POST",
        agent + "/replies",
        staff,
        { body: "Stale" },
        headers(),
      )
    ).statusCode,
    412,
  );
  assert.equal(
    (
      await call(
        "POST",
        agent + "/replies",
        staff,
        { body: "Public answer" },
        headers(2),
      )
    ).statusCode,
    201,
  );
  const publicView = await call("GET", portal, person);
  assert.doesNotMatch(
    publicView.body,
    /PRIVATE_MARKER|workspace_id|author_id|assignee|version|updated_at/,
  );
  assert.deepEqual(
    publicView.json().messages.map((r: { body: string }) => r.body),
    ["My question", "Public answer"],
  );
  const internal = await call("GET", agent, staff);
  assert.equal(internal.json().messages[1].visibility, "private");
  assert.equal(internal.json().messages.length, 3);
  assert.doesNotMatch(JSON.stringify(records), /PRIVATE_MARKER/);
  assert.equal(
    (await call("POST", agent + "/notes", person, { body: "Test" }, headers(3)))
      .statusCode,
    403,
  );
  assert.equal(
    (
      await call(
        "POST",
        agent + "/notes",
        staff,
        { body: "Text", to: "x" },
        headers(3),
      )
    ).statusCode,
    400,
  );
  assert.equal(
    (await call("GET", portal, await login("requester", "south"))).statusCode,
    404,
  );
  assert.equal(
    (await call("GET", agent, await login("agent", "south"))).statusCode,
    404,
  );
});

for (const status of ["pending", "resolved", "closed"])
  test("deduplicate replies to " + status + " history", async (t) => {
    const { db, id, call, login, person, staff, agent, portal } =
      await conversation(t);
    await db.query("UPDATE tickets SET status=$2 WHERE id=$1", [id, status]);
    const old = (await call("GET", portal, person)).json();
    const key = headers();
    const reply = () =>
      call("POST", portal + "/replies", person, { body: "More detail" }, key);
    const [first, second] = await Promise.all([reply(), reply()]);
    assert.equal(first.statusCode, 201);
    assert.deepEqual(first.json(), second.json());
    const target = first.json().id;
    const result = (
      await call("GET", "/v1/me/tickets/" + target, person)
    ).json();
    assert.equal(result.status, "open");
    assert.equal(result.messages.at(-1).body, "More detail");
    assert.equal(
      (await db.query("SELECT id FROM messages WHERE body='More detail'"))
        .rowCount,
      1,
    );
    if (status === "closed") {
      assert.notEqual(target, id);
      assert.equal(result.follows_id, id);
      assert.deepEqual((await call("GET", portal, person)).json(), old);
      assert.equal(
        (
          await call(
            "POST",
            agent + "/replies",
            staff,
            { body: "Late" },
            headers(),
          )
        ).statusCode,
        409,
      );
    } else assert.equal(target, id);
    const foreign = await login("requester", "south");
    assert.equal(
      (
        await call(
          "POST",
          portal + "/replies",
          foreign,
          { body: "Foreign" },
          headers(),
        )
      ).statusCode,
      404,
    );
  });
test("a second requester in the same workspace cannot read or reply", async (t) => {
  const { db, login, call, portal } = await conversation(t);
  await db.query(
    "INSERT INTO members(workspace_id,name,email,role) SELECT id,'Sam','sam@north.example','requester' FROM workspaces WHERE slug='north'",
  );
  const sam = await login("requester", "north", "sam@north.example");
  assert.equal((await call("GET", portal, sam)).statusCode, 404);
  assert.equal(
    (await call("POST", portal + "/replies", sam, { body: "Test" }, headers()))
      .statusCode,
    404,
  );
});
