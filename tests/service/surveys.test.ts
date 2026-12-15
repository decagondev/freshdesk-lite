import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { surveyDesk } from "./surveys.ts";
test("one private invitation per eligible resolution and one answer across conflicting retries", async (t) => {
  const s = await staged(t);
  const { call, db, login } = s;
  const { settings, admin, owner, staff, invite, change, portal, rate, path } =
    await surveyDesk(s);
  assert.equal((await settings(true, 0, staff)).statusCode, 403);
  await change("resolved", 1);
  assert.equal(await invite(), null);
  assert.equal((await settings(true, 0, admin, "save")).json().revision, 1);
  assert.equal((await settings(true, 0, admin, "save")).json().revision, 1);
  assert.equal((await settings()).statusCode, 409);
  assert.equal(await invite(), null);
  await change("open", 2);
  await change("resolved", 3, "again");
  await change("resolved", 3, "again");
  const invitation = await invite();
  assert.deepEqual(Object.keys(invitation).sort(), ["expires_at", "id"]);
  assert.ok(
    Math.abs(Date.parse(invitation.expires_at) - Date.now() - 172800000) <
      30000,
  );
  const token = invitation.id;
  const other = await login("requester", "south");
  for (const [actor, status] of [
    ["", 401],
    [staff, 403],
    [other, 404],
  ] as const) {
    assert.equal(
      (await call("GET", portal + "/survey", actor)).statusCode,
      status,
    );
    assert.equal((await rate(token, 5, "", actor)).statusCode, status);
  }
  for (const score of [0, 1.5, 6])
    assert.equal((await rate(token, score)).statusCode, 400);
  assert.equal((await rate(token, 1, "x".repeat(1001))).statusCode, 400);
  const votes = await Promise.all([
    rate(token),
    rate(token),
    rate(token, 4, "Useful reply", owner, "repeat"),
  ]);
  assert.ok(votes.every((r) => r.statusCode === 200 && r.json().received));
  assert.equal(
    (await rate(token, 4, "Useful reply", owner, "repeat")).statusCode,
    200,
  );
  assert.equal((await rate(token, 2)).statusCode, 409);
  assert.equal(await invite(), null);
  assert.equal((await db.query("SELECT * FROM surveys")).rowCount, 1);
  assert.equal(
    (await db.query("SELECT * FROM audit_events WHERE event='survey.answered'"))
      .rowCount,
    1,
  );
  for (const res of [
    await call("GET", portal, owner),
    await call("GET", path, admin),
  ])
    assert.doesNotMatch(res.body, /Useful reply/);
  const reopen = await files(s).post(portal + "/replies", owner, {
    body: "Further help",
  });
  assert.equal(reopen.statusCode, 201);
  assert.equal(
    (await db.query("SELECT * FROM surveys WHERE invalidated_at IS NOT NULL"))
      .rowCount,
    1,
  );
});
test("expiry, reopening and disabling retire pending invitations while closing keeps a valid one", async (t) => {
  const s = await staged(t);
  const { settings, change, invite, rate, owner } = await surveyDesk(s);
  await settings();
  await change("resolved", 1);
  const first = await invite();
  await s.db.query(
    "UPDATE surveys SET invited_at=now()-interval '3 days',expires_at=now()-interval '1 second'",
  );
  assert.equal(await invite(), null);
  assert.equal((await rate(first.id)).statusCode, 410);
  await change("open", 2);
  await change("resolved", 3);
  const second = await invite();
  await change("open", 4);
  assert.equal((await rate(second.id)).statusCode, 410);
  await change("resolved", 5);
  const third = await invite();
  await settings(false, 1);
  await settings(true, 2);
  assert.equal((await rate(third.id)).statusCode, 410);
  assert.equal(await invite(), null);
  await change("open", 6);
  await change("resolved", 7);
  const last = await invite();
  await change("closed", 8);
  assert.deepEqual(await invite(), last);
  const results = await Promise.all(
    [1, 5].map((score) =>
      files(s).post("/v1/me/surveys/" + last.id, owner, { score }),
    ),
  );
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 409]);
  assert.equal(
    (
      await s.db.query(
        "SELECT * FROM surveys WHERE answered_at IS NOT NULL AND comment IS NULL",
      )
    ).rowCount,
    1,
  );
});
