import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { server } from "../lab/server.js";

test("loopback shell and HTTP customer to agent round trip", async (t) => {
  const app = server().listen(0, "127.0.0.1");
  t.after(() => app.close());
  await once(app, "listening");
  const base = "http://127.0.0.1:" + app.address().port;
  for (const path of ["/", "/style.css", "/ui.js"])
    assert.equal((await fetch(base + path)).status, 200);
  const api = async (command) =>
    (
      await fetch(base + "/desk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      })
    ).json();
  const {
    tickets: [{ id }],
  } = await api({
    actor: "maya",
    action: "create",
    subject: "Account",
    body: "Need help",
  });
  await api({
    actor: "agent",
    action: "note",
    id,
    version: 1,
    body: "STAFF_ONLY",
  });
  await api({
    actor: "agent",
    action: "reply",
    id,
    version: 2,
    body: "Hi Maya",
  });
  const maya = await api({ actor: "maya" });
  assert.equal(maya.tickets[0].messages.at(-1).body, "Hi Maya");
  assert.doesNotMatch(
    JSON.stringify(maya),
    /STAFF_ONLY|DRAFT_ONLY|OTHER_SPACE|version|claimed/,
  );
  assert.deepEqual((await api({ actor: "sam" })).tickets, []);
});
