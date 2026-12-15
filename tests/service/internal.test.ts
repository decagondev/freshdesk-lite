import { test } from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { staffDesk } from "./internal.ts";
import { publish } from "./articles.ts";
import { integration } from "./client.ts";
test("staff audience and approval stay separate from public articles, feed and assistance", async (t) => {
  const s = await staged(t);
  const {
    admin,
    agent,
    post,
    read,
    write,
    edit,
    second,
    guide,
    toggle,
    revoke,
  } = await staffDesk(s);
  const user = await s.login(),
    south = await s.login("admin", "south");
  assert.equal((await read()).enabled, false);
  assert.equal((await write(guide)).statusCode, 409);
  assert.equal(
    (await s.call("GET", "/v1/agent/internal", user)).statusCode,
    403,
  );
  await toggle(true);
  assert.equal((await write(guide, agent)).statusCode, 403);
  const source = await publish(s, admin, "Invoice", "Open Billing.");
  const ticket = (
    await post("/v1/me/tickets", user, { subject: "Question", body: "Invoice" })
  ).json().id;
  await s.db.query(
    "UPDATE workspaces SET draft_daily_limit=20 WHERE slug='north'",
  );
  const { issue, request } = integration(s);
  const key = (await issue(admin, ["read"])).credential;
  const draft = await edit(guide);
  const verify = async (visible: boolean) => {
    const response = await read();
    assert.equal(response.drafts, undefined);
    assert.deepEqual(
      response.articles.map((r: { body: string }) => r.body),
      visible ? [guide.body] : [],
    );
    const search = await s.call(
      "GET",
      "/v1/articles?workspace=north&q=Invoice",
    );
    assert.deepEqual(
      search.json().map((a: { id: string }) => a.id),
      [source.id],
    );
    assert.equal(
      (await s.call("GET", "/v1/articles/" + draft.id + "?workspace=north"))
        .statusCode,
      404,
    );
    assert.equal((await request(key, "articles/" + draft.id)).statusCode, 404);
    for (const path of ["articles", "changes"]) {
      const r = await request(key, path);
      assert.equal(r.statusCode, 200);
      assert.ok(r.body.includes(source.id));
      assert.ok(!r.body.includes(draft.id));
      assert.doesNotMatch(r.body, /Cobalt|Indigo/);
    }
    const suggestion = await s.call(
      "POST",
      "/v1/agent/tickets/" + ticket + "/suggestions",
      agent,
    );
    assert.deepEqual(suggestion.json().sources, [source.id], suggestion.body);
    assert.doesNotMatch(suggestion.body, /Cobalt|Indigo/);
  };
  await verify(false);
  const publishDraft = { ...draft, action: "approve" };
  const approved = (await write(publishDraft, admin, "once")).json();
  assert.deepEqual((await write(publishDraft, admin, "once")).json(), approved);
  assert.equal((await write(publishDraft)).statusCode, 409);
  await verify(true);
  await edit({
    ...guide,
    action: "save",
    ...approved,
    team: second.id,
    body: "Indigo",
  });
  await verify(true);
  const changed = (await read(admin)).drafts[0];
  const moved = await edit({
    action: "approve",
    id: draft.id,
    version: changed.version,
  });
  await verify(false);
  assert.equal((await read(admin)).articles[0].body, "Indigo");

  const restored = await edit({ ...guide, ...moved, action: "save" });
  const current = await edit({ ...restored, action: "approve" });
  await verify(true);
  await toggle(false);
  assert.deepEqual((await read(admin)).articles, []);
  await toggle(true);

  assert.equal(
    (await write({ action: "toggle", enabled: true }, south)).statusCode,
    200,
  );
  assert.equal(
    (await write({ ...current, action: "withdraw" }, south)).statusCode,
    404,
  );
  assert.deepEqual((await read(south)).drafts, []);
  assert.equal((await revoke()).statusCode, 200);
  await verify(false);
  await edit({ ...current, action: "withdraw" });
  assert.deepEqual((await read(admin)).articles, []);
  await verify(false);
});
