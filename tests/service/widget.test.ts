import { test } from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
test("widget never grants a portal session and one code commits one request", async (t) => {
  const { call, mailbox, db, login } = await staged(t);
  const admin = await login("admin");
  const target = { workspace: "north", email: "requester@north.example" };
  const widget = (parent: string) =>
    call(
      "GET",
      "/support/widget?workspace=north&parent=" + encodeURIComponent(parent),
      admin,
    );
  assert.equal((await widget("https://unlisted.example")).statusCode, 403);
  const allowed = await widget("http://127.0.0.1:4193");
  assert.equal(allowed.statusCode, 200);
  assert.match(
    String(allowed.headers["content-security-policy"]),
    /frame-ancestors http:\/\/127.0.0.1:4193;/,
  );
  assert.doesNotMatch(allowed.body, /Robin|My requests|Inbox/);
  const n = mailbox.length;
  for (const email of [
    "agent@north.example",
    "missing@north.example",
    target.email,
  ])
    assert.equal(
      (await call("POST", "/v1/widget/code", "", { ...target, email }))
        .statusCode,
      202,
    );
  assert.equal(mailbox.length, n + 1);
  const code = mailbox.at(-1)!.code;
  const request = { subject: "Question", body: "Example" };
  const post = (overrides = {}) =>
    call("POST", "/v1/widget/request", admin, {
      ...target,
      code,
      request,
      ...overrides,
    });
  assert.equal(
    (await call("POST", "/v1/verify", "", { ...target, code })).statusCode,
    401,
  );
  assert.equal((await post({ workspace: "south" })).statusCode, 401);
  const responses = await Promise.all([post(), post()]);
  for (const res of responses) {
    assert.deepEqual(res.json(), { number: 1 });
    assert.equal(res.headers["set-cookie"], undefined);
  }
  assert.equal(
    (await post({ request: { ...request, body: "Edited" } })).statusCode,
    409,
  );
  assert.equal(
    (await db.query("SELECT * FROM tickets WHERE source='widget'")).rowCount,
    1,
  );
  await db.query("UPDATE widget_codes SET expires_at=now()");
  assert.equal((await post()).statusCode, 401);
});
