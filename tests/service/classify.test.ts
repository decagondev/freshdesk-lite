import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { staged } from "./session.ts";
import { classifyDesk } from "./classify.ts";
const golden = JSON.parse(
  readFileSync("evals/classification.json", "utf8"),
) as [string, string][];
test("labelled public classification abstains on uncertainty and never proposes hidden, retired or private values", async (t) => {
  const s = await staged(t);
  const { agent, post, toggle, create, preview, productId } =
    await classifyDesk(s);
  const ticket = await create("Help me");
  assert.equal((await preview(ticket)).statusCode, 409);
  assert.equal((await toggle(true)).statusCode, 200);
  for (const [text, label] of golden) {
    const path = await create(text);
    const r = await preview(path);
    assert.equal(r.statusCode, 200, r.body);
    const result = r.json();
    assert.equal(result.choice ?? result.reason, label, text);
    if (result.action === "review") {
      assert.equal(result.field, productId);
      assert.match(result.explanation, /only matching choice/);
    }
  }
  assert.equal(
    (
      await s.call(
        "POST",
        ticket + "/notes",
        agent,
        { body: "Desktop" },
        { "if-match": '"1"', "idempotency-key": "private" },
      )
    ).statusCode,
    201,
  );
  assert.equal((await preview(ticket, 2)).json().reason, "uncertain");
  assert.equal((await s.db.query("SELECT * FROM ticket_answers")).rowCount, 0);
  assert.equal(
    (await post("/v1/admin/classification", agent, { enabled: true }))
      .statusCode,
    403,
  );
});
test("only the original reviewer can confirm a current match once, despite racing writes and schema changes", async (t) => {
  const s = await staged(t);
  const {
    admin,
    agent,
    customer,
    post,
    create,
    toggle,
    preview,
    config,
    field,
    privateField,
    productId,
    publish,
    type_id,
  } = await classifyDesk(s);
  await toggle(true);
  const ticket = await create("Desktop");
  const south = await s.login("agent", "south");
  assert.equal((await preview(ticket, 1, south)).statusCode, 404);
  assert.equal((await preview(ticket, 1, customer)).statusCode, 403);
  const input = async (path: string) => {
    const { field, id, choice } = (await preview(path)).json();
    return { action: "confirm", version: 1, field, id, choice };
  };
  const confirm = (
    path: string,
    body: Record<string, unknown>,
    cookie = agent,
    key?: string,
  ) => post(path + "/classification", cookie, body, key);
  const request = await input(ticket);
  for (const invalid of [
    { field: privateField.id },
    { choice: "legacy" },
    { choice: "invalid" },
    { choice: "mobile" },
  ]) {
    assert.equal(
      (await confirm(ticket, { ...request, ...invalid })).statusCode,
      409,
    );
  }
  assert.equal((await confirm(ticket, request, admin)).statusCode, 404);
  assert.equal((await confirm(ticket, request, south)).statusCode, 404);
  await toggle(false);
  assert.equal((await confirm(ticket, request)).statusCode, 409);
  await toggle(true);
  const accept = () => confirm(ticket, request, agent, "once");
  assert.equal((await accept()).json().version, 2);
  assert.equal((await accept()).json().version, 2);
  assert.equal((await confirm(ticket, request)).statusCode, 412);
  assert.equal((await preview(ticket, 2)).json().reason, "uncertain");
  const race = await create("Mobile");
  const pending = await input(race);
  const results = await Promise.all([
    confirm(race, pending),
    s.call(
      "PATCH",
      race,
      admin,
      { priority: "high" },
      { "if-match": '"1"', "idempotency-key": "race" },
    ),
  ]);
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 412]);
  const stale = await create("Desktop");
  const old = await input(stale);
  await publish("fields", {
    id: productId,
    type_id,
    version: config.version,
    field: {
      ...field,
      options: field.options.map((o) =>
        o.key === "desk" ? { ...o, retired: true } : o,
      ),
    },
  });
  assert.equal((await confirm(stale, old)).statusCode, 409);
  assert.equal((await preview(stale)).json().reason, "uncertain");
  assert.equal(
    (
      await s.db.query("SELECT * FROM answer_changes WHERE ticket_id=$1", [
        ticket.split("/").at(-1),
      ])
    ).rowCount,
    1,
  );
  assert.equal((await s.db.query("SELECT * FROM mail_outbox")).rowCount, 0);
});
