import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { dispatchTracker } from "../../app/connectors/tracker.ts";
import { prepareWarnings } from "../../app/deadlines/warnings.ts";
import { runNext } from "../../app/schedule/queue.ts";
import { executeWaiting } from "../../app/schedule/apply.ts";
import { publish } from "./articles.ts";
import { skillDesk } from "./capabilities.ts";
import { pairDesk } from "./case-pair.ts";
import { files } from "./documents.ts";
import { staffDesk } from "./internal.ts";
import { examples, outcomeDesk } from "./outcome-fixture.ts";
import type { staged } from "./session.ts";
import { surveyDesk } from "./surveys.ts";
import { weekdays, enable } from "./targets.ts";
import { trackerDesk } from "./tracker.ts";
import { syncDesk } from "./tracker-sync.ts";
import { warningDesk } from "./warnings.ts";

export const profiles = [
  "calendar",
  "targets",
  "alerts",
  "surveys",
  "reporting",
  "links",
  "merges",
  "tracker",
  "sync",
  "internal",
  "ratings",
  "classification",
  "presets",
  "presence",
  "routing",
  "combined",
] as const;
type Profile = (typeof profiles)[number];
export type Stage = Awaited<ReturnType<typeof staged>>;
export function switches(profile: Profile) {
  const on = (name: Profile) => profile === "combined" || name === profile;
  return {
    on,
    cases: { links: on("links"), merges: on("merges") },
    clocks: on("targets") || on("alerts"),
    tracking: on("tracker") || on("sync"),
  };
}
const reportPath =
  "/v1/agent/reports?from=" +
  examples.date +
  "&to=" +
  examples.date +
  "&zone=UTC";
const path = (id: string) => "/v1/agent/tickets/" + id;
function adminActions(s: Stage, cookie: string) {
  return async (name: string, data: Record<string, unknown>) => {
    const r = await files(s).post("/v1/admin/" + name, cookie, data);
    assert.equal(r.statusCode, 200, name + " " + r.body);
    return r.json();
  };
}
async function engineering(s: Stage, sync: boolean) {
  const synced = sync ? await syncDesk(s) : undefined;
  const desk = synced ?? (await trackerDesk(s));
  if (!synced) await desk.install();
  else {
    const event = {
      kind: "status",
      sequence: 1,
      status: "waiting",
      id: randomUUID(),
    };
    assert.equal((await synced.receive(event)).json().state, "received");
    assert.equal((await synced.receive(event)).json().state, "duplicate");
  }
  const send = (body: Record<string, unknown>) =>
    files(s).post(path(desk.second.id) + "/tracker", desk.agent, body);
  const review = (
    await send({ action: "preview", key: null, summary: "Hold for review" })
  ).json().id;
  assert.equal((await send({ action: "confirm", review })).statusCode, 200);
  return desk.first.id;
}
async function relationships(s: Stage, profile: Profile) {
  const { cases } = switches(profile);
  if (cases.links) {
    const { first, second, connect } = await pairDesk(s);
    assert.equal((await connect(first.id, second.number)).statusCode, 200);
  }
  if (!cases.merges) return;
  const { first, second, admin } = await pairDesk(s);
  const data = { number: second.number, version: 1, other_version: 1 };
  const preview = await s.call(
    "POST",
    path(first.id) + "/merge-preview",
    admin,
    data,
  );
  const body = {
    ...data,
    reason: "Same incident",
    fingerprint: preview.json().fingerprint,
  };
  const merge = () =>
    files(s).post(path(first.id) + "/merge", admin, body, "reviewed");
  const result = await merge();
  assert.equal(result.statusCode, 200, result.body);
  assert.deepEqual((await merge()).json(), result.json());
  return { duplicate: first.id, survivor: second.id };
}

export async function configure(original: Stage, profile: Profile) {
  // Setup helpers share the same three people. Reserve fresh sessions for the independent readers.
  const sessions = new Map<string, Promise<string>>();
  const s: Stage = {
    ...original,
    login(role = "requester", workspace = "north", email) {
      const key = JSON.stringify([role, workspace, email]);
      if (!sessions.has(key))
        sessions.set(key, original.login(role, workspace, email));
      return sessions.get(key)!;
    },
  };
  const { db, call, login } = s,
    { post } = files(s);
  const { on, tracking } = switches(profile);
  const admin = await login("admin"),
    agent = await login("agent"),
    user = await login();
  const save = adminActions(s, admin);
  const w = (await call("GET", "/v1/me", admin)).json().workspace_id;
  if (profile === "combined") {
    await outcomeDesk(s);
    await save("deadline-alerts", { enabled: true, minutes: 10, revision: 0 });
  }
  if (profile === "calendar")
    await save("calendar", {
      enabled: true,
      revision: 0,
      definition: weekdays,
    });
  if (profile === "targets") await enable(s, admin);
  if (profile === "alerts")
    assert.equal((await (await warningDesk(s)).configure()).statusCode, 200);
  if (profile === "surveys") {
    const d = await surveyDesk(s);
    await d.settings();
    await d.change("resolved", 1);
    assert.equal((await d.rate((await d.invite()).id)).statusCode, 200);
  }
  if (profile === "reporting") await save("reporting", { enabled: true });
  const merge = await relationships(s, profile);
  const linked = tracking ? await engineering(s, on("sync")) : undefined;
  let guide: string | undefined;
  if (on("internal")) {
    const d = await staffDesk(s);
    await d.toggle(true);
    const draft = await d.edit(d.guide);
    guide = draft.id;
    await d.edit({ ...draft, action: "approve" });
    assert.equal((await d.read()).articles[0].body, "Cobalt marker");
  }
  const input = { subject: "Question", body: "Invoice" };
  const request = () => post("/v1/me/tickets", user, input, "original");
  const ticket = await request();
  assert.equal(ticket.statusCode, 201, ticket.body);
  assert.deepEqual((await request()).json(), ticket.json());
  const id: string = ticket.json().id;
  if (on("ratings")) {
    await save("ratings", { mode: "simulated" });
    const source = await publish(s, admin, "Invoice", "Open Billing.");
    await db.query("UPDATE workspaces SET draft_daily_limit=10 WHERE id=$1", [
      w,
    ]);
    const suggestion = await call("POST", path(id) + "/suggestions", agent);
    assert.deepEqual(suggestion.json().sources, [source.id]);
    assert.doesNotMatch(suggestion.body, /Cobalt/);
    const rate = await post(path(id) + "/ratings", agent, {
      suggestion: suggestion.json().id,
      rating: "helpful",
      reason: "accurate",
      version: 0,
    });
    assert.equal(rate.statusCode, 200, rate.body);
  }
  for (const name of ["classification", "presence", "presets"] as const)
    if (on(name)) await save(name, { enabled: true });
  if (on("presence"))
    assert.equal(
      (
        await call("POST", path(id) + "/presence", agent, {
          tab: randomUUID(),
          sequence: 1,
          state: "viewing",
        })
      ).statusCode,
      200,
    );
  let preset: string | undefined;
  if (on("presets")) {
    const url = path(id) + "/presets";
    preset = (
      await post(url, admin, {
        action: "create",
        version: 1,
        name: "Prioritise",
        actions: { priority: "high" },
      })
    ).json().id;
    const preview = await post(url, agent, {
      action: "preview",
      version: 1,
      id: preset,
    });
    assert.equal(preview.statusCode, 200, preview.body);
  }
  let skill: { group: string; typed: string } | undefined;
  if (on("routing") || on("classification")) {
    const d = await skillDesk(s);
    if (on("classification")) {
      const typed = await post("/v1/me/tickets", user, {
        subject: "Device",
        body: "Desktop",
        type_id: d.type_id,
        form_version: d.config.version,
      });
      const preview = await post(
        path(typed.json().id) + "/classification",
        agent,
        { action: "preview", version: 1 },
      );
      assert.equal(preview.json().choice, "desk", preview.body);
    }
    if (on("routing")) {
      assert.equal((await d.save(["layout"])).statusCode, 200);
      await save("routing", {
        version: 0,
        config: { enabled: true, rules: d.rules },
      });
      const typed = (await d.create()).json().id;
      assert.equal(
        (await call("GET", path(typed), admin)).json().assignee_id,
        d.staff.id,
      );
      skill = { group: d.group, typed };
    }
  }
  const pending = on("alerts") ? (await prepareWarnings(db, w)).planned : 0;
  if (on("alerts")) assert.ok(pending > 0);
  return { profile, w, id, guide, merge, linked, preset, skill, pending };
}

export type Scenario = Awaited<ReturnType<typeof configure>>;
export async function inspect(s: Stage, c: Scenario, off = false) {
  const { on, cases } = switches(c.profile);
  const agent = await s.login("agent"),
    admin = await s.login("admin");
  const url = path(c.id);
  const current = await s.call("GET", url, agent);
  assert.equal(current.statusCode, 200);
  assert.equal(
    (await s.call("GET", url, await s.login("agent", "south"))).statusCode,
    404,
  );
  const view = current.json();
  assert.equal(view.links_enabled, !off && cases.links);
  assert.equal(view.merges_enabled, !off && cases.merges);
  for (const name of ["presets", "classification", "presence"] as const)
    assert.equal(view[name + "_enabled"], !off && on(name));
  assert.equal(
    (await s.call("GET", url + "/links", agent)).statusCode,
    !off && cases.links ? 200 : 404,
  );
  if (off)
    for (const op of ["merge-preview", "merge", "links"])
      assert.equal(
        (await s.call("POST", url + "/" + op, admin)).statusCode,
        404,
      );
  if (c.merge) {
    const portal = await s.call(
      "GET",
      "/v1/me/tickets/" + c.merge.duplicate,
      await s.login(),
    );
    assert.equal(portal.json().merges[0].id, c.merge.survivor);
    assert.doesNotMatch(portal.body, /Same incident|Cobalt/);
  }
  const internal = (await s.call("GET", "/v1/agent/internal", agent)).json();
  assert.equal(internal.enabled, !off && on("internal"));
  if (c.guide) {
    assert.equal(
      (await s.call("GET", "/v1/articles/" + c.guide + "?workspace=north"))
        .statusCode,
      404,
    );
    assert.doesNotMatch(
      (await s.call("GET", "/v1/articles?workspace=north&q=Invoice")).body,
      /Cobalt/,
    );
    if (!off) assert.equal(internal.articles[0].body, "Cobalt marker");
  }
  const report = (await s.call("GET", reportPath, admin)).json();
  assert.equal(report.enabled, !off && on("reporting"));
  if (!off && on("combined")) {
    assert.deepEqual(report.measures.elapsed, examples.elapsed);
    assert.deepEqual(report.measures.targets, examples.targets);
  }
  return report.measures;
}

export async function disable(s: Stage, c: Scenario) {
  const { on, clocks, tracking } = switches(c.profile);
  const admin = await s.login("admin"),
    save = adminActions(s, admin),
    { post } = files(s);
  if (tracking) {
    if (on("sync"))
      assert.equal(
        (
          await post(path(c.linked!) + "/tracker-sync", admin, {
            action: "toggle",
            enabled: false,
            version: 1,
          })
        ).statusCode,
        200,
      );
    await save("connectors", {
      enabled: false,
      action: "jira",
      destination: "jira",
    });
    let calls = 0;
    const unexpected = async () => {
      calls++;
      return "unknown" as const;
    };
    assert.equal(
      await dispatchTracker(s.db, { lookup: unexpected, submit: unexpected }),
      "denied",
    );
    assert.equal(await dispatchTracker(s.db), null);
    assert.equal(calls, 0);
  }
  if (clocks)
    await save("targets/stop", { policy: 1, alerts: on("alerts") ? 1 : 0 });
  if (on("calendar") || clocks)
    await save("calendar", {
      enabled: false,
      revision: 1,
      definition: weekdays,
    });
  if (c.pending) {
    assert.deepEqual(await prepareWarnings(s.db, c.w), {
      planned: 0,
      cancelled: c.pending,
    });
    assert.equal(
      await runNext(s.db, c.w, executeWaiting, () => new Date("2099-01-01")),
      null,
    );
  }
  if (on("surveys"))
    await save("surveys", { enabled: false, revision: 1, days: 7 });
  if (on("reporting")) await save("reporting", { enabled: false });
  if (on("internal"))
    await save("internal", { action: "toggle", enabled: false });
  if (on("ratings")) {
    await save("ratings", { mode: "off" });
    await s.db.query("UPDATE workspaces SET draft_daily_limit=0 WHERE id=$1", [
      c.w,
    ]);
  }
  for (const name of ["classification", "presence", "presets"] as const)
    if (on(name)) await save(name, { enabled: false });
  if (c.preset)
    assert.equal(
      (
        await post(path(c.id) + "/presets", admin, {
          action: "preview",
          id: c.preset,
          version: 1,
        })
      ).statusCode,
      409,
    );
  if (c.skill) {
    await save("routing", {
      version: 1,
      config: { enabled: false, rules: [] },
    });
    await save("capabilities", {
      group: c.skill.group,
      skills: [],
      version: 1,
    });
    assert.equal(
      (await s.call("GET", path(c.skill.typed), admin)).json().group_id,
      c.skill.group,
    );
  }
  if (on("classification") || on("routing")) {
    const config = (await s.call("GET", "/v1/admin/forms", admin)).json();
    const { id, active, ...form } = config.types[0];
    const next = await save("forms", {
      action: "default",
      id: null,
      version: config.version,
    });
    await save("forms", {
      action: "update",
      id,
      active: false,
      form,
      version: next.version,
    });
  }
  for (const table of [
    "current_intervals",
    "deadline_alerts",
    "simulated_deliveries",
    "action_effects",
  ])
    assert.equal(
      (await s.db.query("SELECT 1 FROM " + table)).rowCount,
      0,
      table,
    );
  await inspect(s, c, true);
}
