import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { weekdays, defaults, basePolicy, enable } from "./targets.ts";
import type { Policy } from "../../app/deadlines/targets.ts";

test("priority and company preview is deterministic, versioned and scoped to the workspace", async (t) => {
  const s = await staged(t);
  const { post } = files(s);
  const admin = await s.login("admin"),
    agent = await s.login("agent"),
    south = await s.login("admin", "south");
  const company = async (actor: string) =>
    (
      await post("/v1/agent/companies", actor, {
        action: "create",
        name: "Example",
      })
    ).json().id;
  const local = await company(admin),
    other = await company(south);
  const path = "/v1/admin/targets";
  const config: Policy = {
    ...basePolicy,
    overrides: [
      {
        enabled: true,
        company_id: null,
        priority: "urgent",
        targets: { ...defaults, first: 30 },
      },
      {
        enabled: true,
        company_id: local,
        priority: null,
        targets: { ...defaults, first: 45 },
      },
      {
        enabled: true,
        company_id: local,
        priority: "urgent",
        targets: { ...defaults, first: 15 },
      },
    ],
  };
  const save = { policy: config, calendar_revision: 1 };
  assert.equal(
    (await post(path, admin, { ...save, calendar_revision: 0 })).statusCode,
    409,
  );
  const cal = "/v1/admin/calendar";
  await post(cal, admin, { definition: weekdays, enabled: true, revision: 0 });
  const preview = (
    company_id: string | null,
    priority: string,
    policy = config,
  ) =>
    post(path + "/preview", admin, {
      ...save,
      policy,
      sample: { company_id, priority },
    });
  for (const [id, priority, reason, first] of [
    [local, "urgent", "company_priority", 15],
    [local, "normal", "company", 45],
    [null, "urgent", "priority", 30],
    [null, "low", "default", 120],
  ] as const) {
    const result = await preview(id, priority);
    assert.equal(result.statusCode, 200, result.body);
    assert.equal(result.json().reason, reason);
    assert.equal(result.json().targets.first, first);
    assert.deepEqual(
      result.json(),
      (
        await preview(id, priority, {
          ...config,
          overrides: [...config.overrides].reverse(),
        })
      ).json(),
    );
  }
  const disabled = {
    ...config,
    overrides: config.overrides.map((r, i) => ({ ...r, enabled: i !== 2 })),
  };
  assert.equal(
    (await preview(local, "urgent", disabled)).json().reason,
    "company",
  );
  assert.equal(
    (await preview(null, "urgent", { ...config, enabled: false })).json()
      .targets,
    null,
  );
  assert.equal((await preview(other, "normal")).statusCode, 422);
  assert.equal(
    (
      await preview(null, "normal", {
        ...config,
        overrides: [...config.overrides, config.overrides[0]],
      })
    ).statusCode,
    400,
  );
  assert.equal((await post(path, agent, save)).statusCode, 403);
  assert.equal(
    (await s.db.query("SELECT * FROM service_policies")).rowCount,
    0,
  );
  const publish = () => post(path, admin, save, "save");
  const [a, b] = await Promise.all([publish(), publish()]);
  assert.deepEqual(a.json(), { revision: 1, enabled: true });
  assert.deepEqual(a.json(), b.json());
  assert.equal((await post(path, admin, save)).statusCode, 409);
  assert.equal((await s.call("GET", path, south)).json().policy.enabled, false);
  await post(cal, admin, { definition: weekdays, enabled: false, revision: 1 });
  assert.equal(
    (await post(path, admin, { ...save, policy: { ...config, revision: 1 } }))
      .statusCode,
    409,
  );
});
test("ticket selections preserve input revisions after priority changes and disabling stops new selections", async (t) => {
  const s = await staged(t);
  const { call, login } = s;
  const { post } = files(s);
  const owner = await login(),
    admin = await login("admin"),
    staff = await login("agent"),
    south = await login("agent", "south");

  const policy: Policy = {
    ...basePolicy,
    overrides: [
      {
        enabled: true,
        company_id: null,
        priority: "urgent",
        targets: { first: 30, next: 20, resolution: 90 },
      },
    ],
  };
  await enable(s, admin, weekdays, policy);
  const { id } = (
    await post("/v1/me/tickets", owner, { subject: "Topic", body: "Question" })
  ).json();
  const path = "/v1/agent/tickets/" + id;
  const decisions = (actor = staff) => call("GET", path + "/targets", actor);
  const first = (await decisions()).json();
  assert.deepEqual(first, [
    {
      version: 1,
      priority: "normal",
      reason: "default",
      calendar_revision: 1,
      policy_revision: 1,
      targets: defaults,
    },
  ]);
  assert.equal((await decisions(south)).statusCode, 404);
  assert.equal((await decisions(owner)).statusCode, 403);
  assert.equal(
    (
      await call(
        "PATCH",
        path,
        staff,
        { priority: "urgent" },
        { "idempotency-key": "edit", "if-match": '"1"' },
      )
    ).statusCode,
    200,
  );
  const publish = (revision: number, enabled = true) =>
    post("/v1/admin/targets", admin, {
      calendar_revision: 2,
      policy: { ...policy, revision, enabled },
    });
  await post("/v1/admin/calendar", admin, {
    revision: 1,
    enabled: true,
    definition: { ...weekdays, zone: "UTC" },
  });
  assert.equal((await publish(1)).statusCode, 200);
  const follow = (key: string) =>
    post(
      "/v1/me/tickets/" + id + "/replies",
      owner,
      { body: "Follow-up" },
      key,
    );
  assert.equal((await follow("again")).statusCode, 201);
  await follow("again");
  const items = (await decisions()).json();
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], first[0]);
  assert.deepEqual(items[1], {
    version: 3,
    priority: "urgent",
    reason: "priority",
    calendar_revision: 2,
    policy_revision: 2,
    targets: policy.overrides[0].targets,
  });
  assert.equal((await publish(2, false)).statusCode, 200);
  assert.equal((await follow("off")).statusCode, 201);
  assert.deepEqual((await decisions()).json(), items);
  await s.db.query(
    "UPDATE members SET staff_scope='restricted' WHERE role='agent'",
  );
  assert.equal((await decisions()).statusCode, 404);
});
