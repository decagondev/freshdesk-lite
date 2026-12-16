import assert from "node:assert/strict";
import { files } from "./documents.ts";
import test from "node:test";
import { staged } from "./session.ts";
import { caseStage } from "./case-pair.ts";
import { configure, inspect, disable, switches } from "./optional.ts";
test("combined desk stops queued effects, keeps historical records and fails closed after restart", async (t) => {
  const s = await caseStage(t, switches("combined").cases);
  const c = await configure(s, "combined");
  await inspect(s, c);
  await s.app.close();
  const restarted = await staged(t, s.store, s.db);
  await disable(restarted, c);
  assert.ok(c.merge);
  const customer = await restarted.login();
  const old = "/v1/me/tickets/" + c.merge.duplicate;
  const reply = () =>
    files(restarted).post(
      old + "/replies",
      customer,
      { body: "More details" },
      "after-stop",
    );
  const receipt = await reply();
  assert.equal(receipt.json().id, c.merge.survivor);
  assert.deepEqual((await reply()).json(), receipt.json());
  const live = await restarted.call(
    "GET",
    "/v1/me/tickets/" + c.merge.survivor,
    customer,
  );
  assert.equal(live.json().messages.length, 2);
  assert.doesNotMatch(live.body, /Cobalt|Same incident/);
  const blocked = await restarted.call(
    "GET",
    old,
    await restarted.login("requester", "south"),
  );
  assert.equal(blocked.statusCode, 404);
});
