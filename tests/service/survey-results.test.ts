import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { surveyDesk } from "./surveys.ts";
import { files } from "./documents.ts";
import { integration } from "./client.ts";

test("feedback follows visible led teams, excludes reopened ratings and never enters ordinary feeds", async (t) => {
  const s = await staged(t);
  const { call, login } = s,
    { post } = files(s);
  const { admin, staff, owner, change, settings, invite, rate, path, portal } =
    await surveyDesk(s);
  const query = "/v1/agent/feedback";
  const report = async (cookie: string, filter = "") => {
    const r = await call("GET", query + filter, cookie);
    assert.equal(r.statusCode, 200, r.body);
    return r.json();
  };
  const member = (await call("GET", "/v1/admin/staff-access", admin)).json()[0];
  const group = async (name: string, lead: boolean) =>
    (
      await post("/v1/agent/groups", admin, {
        action: "create",
        name,
        roster: [{ id: member.id, lead }],
      })
    ).json().id;
  const a = await group("Morning", true),
    b = await group("Evening", false);
  const move = async (group_id: string, version: number) => {
    const result = await call(
      "PATCH",
      path,
      admin,
      { group_id },
      { "if-match": '"' + version + '"', "idempotency-key": "move" + version },
    );
    assert.equal(result.statusCode, 200, result.body);
  };
  const { request, issue } = integration(s);
  const service = (await issue(admin, ["read"])).credential;
  const restricted = async () => {
    for (const r of [
      await request(service, "tickets"),
      await request(service, "changes"),
      await call("GET", path, staff),
      await call("GET", portal, owner),
    ]) {
      assert.equal(r.statusCode, 200);
      assert.doesNotMatch(r.body, /Useful reply/);
    }
    assert.equal((await request(service, "feedback")).statusCode, 404);
    assert.equal(
      (
        await call("GET", query, "", undefined, {
          authorization: "Bearer " + service,
        })
      ).statusCode,
      401,
    );
    assert.equal((await call("GET", query, owner)).statusCode, 403);
  };
  await settings();
  await move(a, 1);
  await change("resolved", 2);
  const first = await invite();
  await rate(first.id);
  await rate(first.id);
  assert.equal((await call("GET", query, staff)).statusCode, 403);
  await restricted();
  const scope = await post("/v1/admin/staff-access", admin, {
    id: member.id,
    version: member.version,
    scope: "lead",
    outside: true,
    unassigned: true,
  });
  assert.equal(scope.statusCode, 200, scope.body);
  const visible = await report(staff);
  assert.deepEqual(visible.teams, [
    { team: a, name: "Morning", rated: 1, satisfied: 1 },
  ]);
  assert.equal(visible.items[0].comment, "Useful reply");
  assert.deepEqual(await report(staff), visible);
  assert.deepEqual((await report(await login("admin", "south"))).teams, []);
  await move(b, 3);
  await restricted();
  assert.deepEqual((await report(staff)).items, []);
  assert.deepEqual((await report(staff, "?team=" + b)).teams, []);
  assert.equal(
    (await call("GET", query + "?after=" + visible.items[0].id, staff))
      .statusCode,
    404,
  );
  assert.deepEqual((await report(admin)).teams, [
    { team: b, name: "Evening", rated: 1, satisfied: 1 },
  ]);
  await change("open", 4);
  await change("resolved", 5);
  await rate((await invite()).id, 2);
  const result = await report(admin, "?team=" + b);
  assert.deepEqual(result.teams, [
    { team: b, name: "Evening", rated: 1, satisfied: 0 },
  ]);
  assert.equal(result.items.length, 2);
  assert.ok(result.items[1].invalidated_at);
  assert.equal((await report(admin, "?team=" + a)).items.length, 0);
});
test("history paginates stable equal-time ratings without inflating team counts", async (t) => {
  const s = await staged(t);
  const { settings, change, admin, invite, rate } = await surveyDesk(s);
  await settings();
  for (let i = 1; i <= 51; i += 2) {
    if (i > 1) await change("open", i - 1);
    await change("resolved", i);
    await rate((await invite()).id);
  }
  await s.db.query("UPDATE surveys SET answered_at=now()");
  const path = "/v1/agent/feedback?team=none";
  const first = (await s.call("GET", path, admin)).json();
  assert.equal(first.items.length, 25);
  const last = (
    await s.call("GET", path + "&after=" + first.next, admin)
  ).json();
  assert.equal(last.items.length, 1);
  assert.equal(last.next, null);
  assert.equal(
    new Set([...first.items, ...last.items].map((i) => i.id)).size,
    26,
  );
  assert.deepEqual(last.teams, first.teams);
  assert.equal(last.teams[0].rated, 1);
});
