import { test } from "node:test";
import { strict as assert } from "node:assert";
import { staged } from "./session.ts";
import { skillDesk } from "./capabilities.ts";
import { routeNew } from "../../app/apply-routing.ts";
import { tx } from "../../app/database.ts";

test("capability routing applies the first match once, preserves manual work and fails to triage on a skill change", async (t) => {
  const s = await staged(t);
  const {
    admin,
    user,
    agent,
    staff,
    post,
    rules,
    rule,
    group,
    specialist,
    preview,
    create,
    save,
    amount,
    child,
    config,
    module,
    type_id,
    publish: changeField,
  } = await skillDesk(s);
  const south = await s.login("admin", "south");
  assert.equal((await save(["layout"], 0, agent)).statusCode, 403);
  assert.equal((await save(["layout"], 0, south)).statusCode, 404);
  const publish = (target: object, who = admin) =>
    post("/v1/admin/routing", who, {
      version: 0,
      config: { enabled: true, rules: [target, rules[1]] },
    });
  assert.equal((await publish(rule)).statusCode, 422);
  assert.equal((await save(["layout"])).statusCode, 200);
  assert.equal((await save([])).statusCode, 409);
  assert.equal((await publish(rule, south)).statusCode, 422);
  assert.equal(
    (
      await publish({
        ...rule,
        specialist: { ...specialist, module: { field: child.id, key: "map" } },
      })
    ).statusCode,
    422,
  );
  const first = await preview();
  assert.equal(first.position, 1);
  assert.equal(first.action.assignee, staff.id);
  assert.equal(first.specialist.group, group);
  assert.equal((await publish(rule)).statusCode, 200);
  const read = async (id: string) =>
    (await s.call("GET", "/v1/agent/tickets/" + id, admin)).json();
  const { id } = (await create("one")).json();
  const ticket = await read(id);
  assert.deepEqual(ticket.routing.specialist, first.specialist);
  assert.equal(ticket.group_id, group);
  assert.equal(ticket.assignee_id, staff.id);
  assert.equal(ticket.priority, "high");
  const portal = await s.call("GET", "/v1/me/tickets/" + id, user);
  assert.equal(portal.statusCode, 200);
  assert.doesNotMatch(portal.body, /layout|Editors|specialist/);
  const patch = await s.call(
    "PATCH",
    "/v1/agent/tickets/" + id,
    admin,
    { assignee_id: null, group_id: null, priority: "normal" },
    { "idempotency-key": "manual", "if-match": '"1"' },
  );
  assert.equal(patch.statusCode, 200, patch.body);
  await save([], 1);
  assert.equal((await create("one")).json().id, id);
  await tx(s.db, (c) => routeNew(c, staff.workspace_id, id));
  const changed = await read(id);
  assert.equal(changed.assignee_id, null);
  assert.equal(changed.group_id, null);
  assert.equal(changed.priority, "normal");
  assert.deepEqual(changed.routing, ticket.routing);
  const fallback = await preview();
  const unassigned = await read((await create()).json().id);
  assert.equal(fallback.reason, "inactive_target");
  assert.equal(unassigned.routing.position, 1);
  assert.deepEqual(unassigned.routing.specialist, fallback.specialist);
  assert.equal(unassigned.priority, "normal");
  assert.equal(unassigned.assignee_id, null);
  const other = await read(
    (
      await create(undefined, { [amount.id]: "mobile", [child.id]: "map" })
    ).json().id,
  );
  assert.equal(other.routing.position, 2);
  assert.equal(other.priority, "low");
  assert.equal(
    (await s.db.query("SELECT * FROM routing_decisions")).rowCount,
    3,
  );
  await changeField("fields", {
    type_id,
    id: child.id,
    field: { ...module, visibility: "hidden" },
    version: config.version,
  });
  const redacted = await read(id);
  assert.equal(redacted.routing.specialist.module, undefined);
  assert.equal(redacted.routing.specialist.team, "Editors");
});
test("a retired module cannot be published or assigned even on a legacy creation event", async (t) => {
  const s = await staged(t);
  const {
    admin,
    post,
    save,
    preview,
    create,
    staff,
    publish,
    module,
    child,
    type_id,
    config,
    rules,
  } = await skillDesk(s);
  await save(["layout"]);
  const { id } = (await create()).json();
  const activate = (version: number) =>
    post("/v1/admin/routing", admin, {
      version,
      config: { enabled: true, rules },
    });
  assert.equal((await activate(0)).statusCode, 200);
  await publish("fields", {
    version: config.version,
    type_id,
    id: child.id,
    field: {
      ...module,
      options: [{ ...module.options[0], retired: true }, module.options[1]],
    },
  });
  assert.equal((await activate(1)).statusCode, 422);
  const expected = await preview();
  assert.equal(expected.specialist.fallback, "Choice unavailable");
  // Rehearse a pre-existing, unprocessed version-one intake from the old form.
  await s.db.query("DELETE FROM routing_decisions WHERE ticket_id=$1", [id]);
  await tx(s.db, (c) => routeNew(c, staff.workspace_id, id));
  const result = (await s.call("GET", "/v1/agent/tickets/" + id, admin)).json();
  assert.equal(result.assignee_id, null);
  assert.deepEqual(result.routing.specialist, expected.specialist);
});
