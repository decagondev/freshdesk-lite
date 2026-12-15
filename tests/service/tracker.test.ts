import test from "node:test";
import assert from "node:assert/strict";
import { trackerDesk } from "./tracker.ts";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { dispatchIssue } from "../../app/connectors/issues.ts";
import {
  dispatchTracker,
  simulatedTracker,
} from "../../app/connectors/tracker.ts";
test("reviewed hand-off reconciles delayed confirmation without creating twice or touching GitHub", async (t) => {
  const s = await staged(t);
  const { db } = s;
  const {
    agent,
    admin,
    customer,
    install,
    view,
    ticketPath,
    send,
    preview,
    confirm,
    first,
  } = await trackerDesk(s);
  await install(true, "github");
  const github = (body: Record<string, unknown>) =>
    files(s).post(ticketPath + "/escalation", agent, body);
  const saved = await github({ action: "preview", summary: "Prior handoff" });
  await github({ action: "confirm", preview: saved.json().id });
  assert.equal(await dispatchIssue(db), "linked");
  const prior = (await view()).escalation;
  assert.equal((await preview()).statusCode, 409);
  assert.equal((await install(true, "jira", agent)).statusCode, 403);
  await install();
  const id = (await preview()).json().id;
  assert.equal((await confirm(id, admin)).statusCode, 409);
  assert.equal((await confirm(id, customer)).statusCode, 403);
  assert.equal(
    (await confirm(id, await s.login("agent", "south"))).statusCode,
    404,
  );
  const results = await Promise.all([
    confirm(id, agent, "once"),
    confirm(id, agent, "once"),
  ]);
  assert.ok(results.every((r) => r.statusCode === 200));
  assert.equal((await confirm(id)).statusCode, 409);
  const local = simulatedTracker(db);
  let creates = 0;
  const delayed = {
    ...local,
    submit: async (input: Parameters<typeof local.submit>[0]) => {
      creates++;
      assert.equal(input.summary, "Edited engineering summary");
      assert.doesNotMatch(JSON.stringify(input), /Main case|message|@/);
      await local.submit(input);
      return "unknown" as const;
    },
  };
  assert.equal(await dispatchTracker(db, delayed), "uncertain");
  assert.equal(await dispatchTracker(db, delayed), null);
  assert.equal((await preview()).statusCode, 409);
  await send({ action: "check" });
  assert.equal(
    await dispatchTracker(db, { ...delayed, lookup: async () => "unknown" }),
    "uncertain",
  );
  await send({ action: "check" });
  assert.equal(await dispatchTracker(db, delayed), "linked");
  assert.equal(creates, 1);
  assert.deepEqual((await view()).escalation, prior);
  assert.match((await view()).tracker.key, /^ENG-/);
  assert.equal(
    (
      await db.query(
        "SELECT * FROM simulated_tracker WHERE operation IS NOT NULL",
      )
    ).rowCount,
    1,
  );
  assert.doesNotMatch(
    (await s.call("GET", "/v1/me/tickets/" + first.id, customer)).body,
    /Edited engineering|ENG-/,
  );
});
test("missing permission, absence and linking an existing issue require a fresh review", async (t) => {
  const s = await staged(t);
  const { db } = s;
  const { install, preview, confirm, view, send } = await trackerDesk(s);
  await install();
  const id = (await preview()).json().id;
  await confirm(id);
  assert.equal(
    await dispatchTracker(db, {
      ...simulatedTracker(db),
      submit: async () => "denied",
    }),
    "denied",
  );
  assert.equal((await confirm(id)).statusCode, 409);
  await confirm((await preview()).json().id);
  assert.equal(
    await dispatchTracker(db, {
      ...simulatedTracker(db),
      submit: async () => "unknown",
    }),
    "uncertain",
  );
  await send({ action: "check" });
  assert.equal(await dispatchTracker(db), "absent");
  await confirm((await preview("ENG-1")).json().id);
  assert.equal(await dispatchTracker(db), "linked");
  assert.equal((await view()).tracker.key, "ENG-1");
  assert.equal((await db.query("SELECT * FROM simulated_tracker")).rowCount, 1);
});
test("dispatch rechecks assignment and connector enablement after confirmation", async (t) => {
  const s = await staged(t);
  const { install, preview, confirm } = await trackerDesk(s);
  await install();
  await confirm((await preview()).json().id);
  await install(false);
  assert.equal(await dispatchTracker(s.db), "denied");
  await install();
  await confirm((await preview()).json().id);
  await s.db.query(
    "UPDATE members SET staff_scope='restricted' WHERE role='agent'",
  );
  assert.equal(await dispatchTracker(s.db), "denied");
});
