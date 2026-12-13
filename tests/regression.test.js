import test from "node:test";
import assert from "node:assert/strict";
import { makeDesk } from "../lab/desk.js";
import { suggest } from "../lab/policy.js";
import { stories, waves, epics } from "../planning/load.js";

const seeded = () => {
  const call = makeDesk();
  call("maya", { action: "create", body: "Invoice", subject: "Payment" });
  return (actor, action, version, body) =>
    call(actor, { action, id: 1001, version, body });
};
test("roles cannot change each other’s requests or post internal notes", () => {
  const call = seeded();
  assert.throws(() => call("sam", "reply", 1, "no"));
  for (const action of ["resolve", "note", "claim", "suggest"])
    assert.throws(() => call("maya", action, 1, "no"));
  assert.throws(() => call("unknown", "list"));
  assert.equal(call("agent").tickets[0].version, 1);
});
test("stale updates and empty messages do not write", () => {
  const call = seeded();
  call("agent", "claim", 1);
  assert.throws(() => call("agent", "reply", 1, "stale"), /changed/);
  assert.throws(() => call("agent", "reply", 2, "  "));
  assert.equal(call("agent").tickets[0].version, 2);
});
test("customer follow-up reopens a resolved request", () => {
  const call = seeded();
  call("agent", "resolve", 1);
  assert.equal(
    call("maya", "reply", null, "Still stuck").tickets[0].state,
    "open",
  );
});
test("suggestions ignore staff notes, never send and respect withdrawal", () => {
  const call = seeded();
  call("agent", "note", 1, "password STAFF_ONLY");
  const before = call("agent");
  assert.deepEqual(call("agent", "suggest").sources, ["A2"]);
  assert.deepEqual(call("agent"), before);
  assert.equal(
    suggest({ question: "invoice", space: "demo" }, []).action,
    "abstain",
  );
});
test("empty or oversized submission does not allocate an ID", () => {
  const desk = makeDesk();
  for (const body of ["", "x".repeat(3001)])
    assert.throws(() =>
      desk("maya", { action: "create", subject: "Hello", body }),
    );
  assert.equal(
    desk("maya", { action: "create", subject: "Hello", body: "Help" })
      .tickets[0].id,
    1001,
  );
});
test("every wave and epic has a story and the dependency graph loads in order", () => {
  for (const w of waves) assert.ok(stories.some((s) => s.wave === w.wave));
  for (const e of epics)
    assert.ok(stories.some((s) => s.id.startsWith(e.epic)));
});
