import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { weekdays, basePolicy, enable } from "./targets.ts";
import { minute } from "../../app/deadlines/calendar.ts";
import { resolution } from "../../app/deadlines/resolution.ts";
test("resolution ledger preserves working time across waiting reasons, holidays and previous breaches", () => {
  const cases = JSON.parse(readFileSync("evals/resolution.json", "utf8"));
  for (const sample of cases) {
    const history = sample.events.map(
      ([at, label]: [string, string], i: number) => ({
        version: i + 2,
        at,
        label,
        status: ["open", "resolved"].includes(label) ? label : "pending",
        paused: ["customer", "supplier"].includes(label),
      }),
    );
    const cycle = {
      version: 1,
      started_at: sample.start,
      history,
      minutes: 480,
      calendar: { ...weekdays, holidays: sample.holidays },
    };
    const result = resolution(cycle, new Date("2026-12-18T10:00Z"));
    assert.equal(result.due, Date.parse(sample.due), sample.name);
    assert.equal(result.state, sample.outcome);
    assert.equal(result.counted / minute, sample.counted);
    assert.equal(result.excluded / minute, sample.paused);
    assert.equal(result.outside / minute, sample.outside);
    assert.deepEqual(
      resolution(
        { ...cycle, history: [...history, ...history] },
        new Date("2026-12-18T10:00Z"),
      ),
      result,
    );
    const paused = resolution(cycle, new Date(history[0].at));
    if (sample.name.startsWith("Pause after"))
      assert.equal(paused.state, "overdue");
    else {
      assert.equal(paused.state, "paused");
      assert.equal(paused.due, null);
      assert.equal(paused.counted / minute, 60);
    }
  }
});
test("pause policy is pinned, resolved history survives reopening and a closed follow-up starts independently", async (t) => {
  const s = await staged(t);
  const { login, call } = s;
  const { post } = files(s);
  const admin = await login("admin"),
    owner = await login(),
    staff = await login("agent"),
    other = await login("admin", "south");
  const add = async (actor: string, label: string, state = "pending") =>
    (
      await post("/v1/admin/statuses", actor, {
        action: "create",
        label,
        state,
      })
    ).json().id;
  const a = await add(admin, "Awaiting reply"),
    b = await add(admin, "Awaiting supplier"),
    foreign = await add(other, "Elsewhere"),
    open = await add(admin, "Triage", "open");
  await enable(s, admin, weekdays, { ...basePolicy, pauses: [a, b] });
  const targets = (pauses: string[]) =>
    post("/v1/admin/targets", admin, {
      policy: { ...basePolicy, pauses, revision: 1 },
      calendar_revision: 1,
    });
  for (const bad of [[foreign], [open], [a, a]])
    assert.ok([400, 422].includes((await targets(bad)).statusCode));
  const { id } = (
    await post("/v1/me/tickets", owner, { subject: "Service", body: "First" })
  ).json();
  const url = "/v1/agent/tickets/" + id,
    portal = "/v1/me/tickets/" + id;
  const cycles = async () => (await call("GET", url, staff)).json().cycles;
  const set = async (status: string, version: number) => {
    const r = await call(
      "PATCH",
      url,
      staff,
      { status },
      { "if-match": '"' + version + '"', "idempotency-key": "set" + version },
    );
    assert.equal(r.statusCode, 200, r.body);
  };
  assert.equal((await cycles())[0].state, "waiting");
  await set(a, 1);
  const held = (await cycles())[0];
  assert.equal(held.state, "paused");
  assert.equal((await targets(["pending"])).statusCode, 200);
  await set(b, 2);
  const waiting = (await cycles())[0];
  assert.equal(waiting.paused_at, held.paused_at);
  assert.equal(waiting.segments.length, 3);
  await set("pending", 3);
  assert.equal((await cycles())[0].state, "waiting");
  await set("resolved", 4);
  const first = (await cycles())[0];
  assert.equal(first.state, "met");
  assert.equal(first.finish.version, 5);
  assert.equal(first.segments[2].label, "Awaiting supplier");

  const reopen = () =>
    post(portal + "/replies", owner, { body: "Need more" }, "reopen");
  assert.equal((await reopen()).statusCode, 201);
  assert.equal((await reopen()).statusCode, 201);
  const reopened = await cycles();
  assert.equal(reopened.length, 2);
  assert.deepEqual(reopened[0], first);
  assert.equal(reopened[1].policy_revision, 2);
  assert.equal(reopened[1].version, 6);
  await set("pending", 6);
  assert.equal((await cycles())[1].state, "paused");
  await set("resolved", 7);
  await set("open", 8);
  assert.equal((await cycles()).length, 3);
  await set("resolved", 9);
  await set("closed", 10);
  const follow = (
    await post(portal + "/replies", owner, { body: "Related" })
  ).json();
  assert.notEqual(follow.id, id);
  const linked = (
    await call("GET", "/v1/agent/tickets/" + follow.id, staff)
  ).json();
  assert.equal(linked.cycles.length, 1);
  assert.equal(linked.cycles[0].version, 1);
  assert.equal((await cycles()).length, 3);
  assert.equal((await call("GET", url, other)).statusCode, 404);
  assert.doesNotMatch(
    (await call("GET", portal, owner)).body,
    /cycles|policy_revision|Awaiting supplier/,
  );
});
