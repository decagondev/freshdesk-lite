import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { staged } from "./session.ts";
import { publish } from "./articles.ts";
import { generate, simulated } from "../../app/drafts.ts";
import { dispatchNotice } from "../../app/notifications.ts";
import { dispatchIssue } from "../../app/connectors/issues.ts";

test("One ticket disappears across staff surfaces, including outstanding work and replay", async (t) => {
  const s = await staged(t);
  const { call, login, db } = s;
  const admin = await login("admin"),
    agent = await login("agent"),
    customer = await login(),
    other = await login("agent", "south");
  const get = (path: string, cookie = agent) => call("GET", path, cookie);
  const post = (
    path: string,
    data: Record<string, unknown> = {},
    cookie = agent,
    key: string = randomUUID(),
  ) => call("POST", path, cookie, data, { "idempotency-key": key });
  const ok = async (req: ReturnType<typeof call>) => {
    const r = await req;
    assert.ok(r.statusCode >= 200 && r.statusCode < 300, r.body);
    return r.json();
  };
  const staff = (await ok(get("/v1/me"))).id;
  const peer = (await ok(get("/v1/me", admin))).id;
  const w = (
    await db.query(
      "UPDATE workspaces SET draft_daily_limit=15,screenshot_mode='simulated' WHERE slug='north' RETURNING id",
    )
  ).rows[0].id;
  await publish(s, admin, "Invoice", "Open Billing.");
  const groupPath = "/v1/agent/groups";
  const group = async (name: string) =>
    ok(
      post(
        groupPath,
        {
          action: "create",
          name,
          roster: [
            { id: staff, lead: false },
            { id: peer, lead: true },
          ],
        },
        admin,
      ),
    );
  const a = await group("First"),
    b = await group("Second");
  await ok(
    post(
      "/v1/admin/staff-access",
      {
        id: staff,
        scope: "restricted",
        version: 1,
        unassigned: false,
        outside: false,
      },
      admin,
    ),
  );
  await ok(post("/v1/agent/alerts", { assignments: true, replies: false }));
  const url = "/v1/agent/tickets";
  const bytes = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "#000" },
  })
    .png()
    .toBuffer();
  const ticket = await ok(
    post(
      "/v1/me/tickets",
      {
        subject: "Orchid",
        body: "Invoice",
        attachment: { mime: "image/png", base64: bytes.toString("base64") },
      },
      customer,
    ),
  );
  const sibling = await ok(
    post("/v1/me/tickets", { subject: "Lime", body: "Invoice" }, customer),
  );
  const path = url + "/" + ticket.id;
  const follow = url + "/" + sibling.id;
  await db.query(
    "UPDATE tickets SET group_id=$1,assignee_id=$2,follows_id=$3 WHERE id=$4",
    [b.id, staff, ticket.id, sibling.id],
  );
  assert.equal((await get(path)).statusCode, 404);
  const patch = () =>
    call(
      "PATCH",
      path,
      agent,
      { priority: "high", tags: { add: ["Orchid"] } },
      { "if-match": '"2"', "idempotency-key": "change" },
    );
  await ok(
    call(
      "PATCH",
      path,
      admin,
      { group_id: a.id, assignee_id: staff },
      { "if-match": '"1"', "idempotency-key": "route" },
    ),
  );
  await ok(patch());
  const detail = await ok(get(path));
  const message = detail.messages[0].id;
  const grant = "/v1/screenshots/" + message + "/grant";
  const file = "/v1/screenshots/" + (await ok(post(grant))).grant_id;
  const snippet = (
    await db.query(
      "INSERT INTO snippets(workspace_id,name,folder,body) VALUES($1,'Hello','Greetings','Hello {{requester}}') RETURNING id",
      [w],
    )
  ).rows[0].id;
  const insert = path + "/snippets/" + snippet;
  await db.query(
    "INSERT INTO chat_sessions(workspace_id,ticket_id,digest) VALUES($1,$2,$3)",
    [w, ticket.id, randomUUID()],
  );
  const calls = "/v1/agent/calls";
  const record = () =>
    post(
      calls,
      {
        reference: ticket.number,
        phone: null,
        summary: "Orchid",
        outcome: "answered",
        confirmed: true,
        callback: new Date(1900000000000).toISOString(),
      },
      agent,
      "record",
    );
  const callback = (await ok(record())).id;
  const draft = await ok(post(path + "/suggestions"));
  assert.equal(draft.action, "draft");
  await db.query(
    "INSERT INTO connector_destinations(workspace_id,destination,state) VALUES($1,'github','active')",
    [w],
  );
  const preview = await ok(
    post(path + "/escalation", { action: "preview", summary: "Review Orchid" }),
  );
  await ok(
    post(path + "/escalation", { action: "confirm", preview: preview.id }),
  );
  const link =
    "/v1/agent/sandbox/engineering/issues/" +
    (
      await db.query(
        "INSERT INTO simulated_issues(workspace_id,ticket_id,summary) VALUES($1,$2,'Orchid') RETURNING number",
        [w, ticket.id],
      )
    ).rows[0].number;
  const history = "/history?scope=customer";
  const surfaces = async (visible: boolean) => {
    const count = Number(visible);
    for (const q of ["Orchid", "%23" + ticket.number]) {
      const queue = await ok(get(url + "?q=" + q));
      assert.equal(queue.counts.all, count);
      assert.equal(queue.tags.length, count);
      assert.equal(queue.tickets.length, count);
      const rows = await ok(get("/v1/agent/export?q=" + q));
      assert.equal(rows.length, count);
      if (visible)
        assert.deepEqual(Object.keys(rows[0]).sort(), [
          "number",
          "priority",
          "status",
          "subject",
        ]);
    }
    assert.equal(
      (await ok(get(follow))).follows_id,
      visible ? ticket.id : null,
    );
    assert.equal((await ok(get(follow + history))).total, count);
    assert.equal((await ok(get(calls))).length, count);
    assert.equal((await ok(get("/v1/agent/chat"))).active?.length ?? 0, count);
    for (const p of [path, path + history, insert, link, file]) {
      assert.equal((await get(p)).statusCode, visible ? 200 : 404, p);
      assert.equal((await get(p, other)).statusCode, 404, p);
    }
    for (const p of [grant, path + "/evidence", path + "/suggestions"]) {
      assert.equal((await post(p)).statusCode, visible ? 200 : 404, p);
    }
  };
  await surfaces(true);
  assert.equal(
    (await post("/v1/agent/chat", { available: true })).statusCode,
    403,
  );
  await assert.rejects(
    generate(db, w, ticket.id, staff, async (data, signal) => {
      await ok(
        post(
          groupPath,
          {
            ...a,
            action: "update",
            name: "First",
            active: true,
            roster: [{ id: peer, lead: true }],
          },
          admin,
        ),
      );
      return simulated(data, signal);
    }),
    { statusCode: 404 },
  );
  await surfaces(false);
  assert.equal((await patch()).statusCode, 404);
  assert.equal((await record()).statusCode, 404);
  assert.equal(
    (await post(calls + "/complete", { id: callback })).statusCode,
    409,
  );
  assert.equal(
    (
      await post(path + "/suggestions/review", {
        id: draft.id,
        action: "discard",
      })
    ).statusCode,
    404,
  );
  assert.equal(
    (await post(path + "/escalation", { action: "preview", summary: "Again" }))
      .statusCode,
    404,
  );
  assert.equal((await dispatchNotice(db))?.state, "suppressed");
  assert.equal(
    await dispatchIssue(db, async () => {
      throw Error("No dispatch expected");
    }),
    "denied",
  );
  assert.equal((await get(path, admin)).statusCode, 200);
  assert.equal(
    (await get("/v1/me/tickets/" + ticket.id, customer)).statusCode,
    200,
  );
});
