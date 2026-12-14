import test from "node:test";
import assert from "node:assert/strict";
import { staged } from "./session.ts";
import { integration } from "./client.ts";
import { files } from "./documents.ts";
import { publish } from "./articles.ts";

test("polling pages resume on identical times, replay, reverse commits and concurrent readers", async (t) => {
  const s = await staged(t);
  const { db } = s;
  const { issue, request } = integration(s);
  const admin = await s.login("admin"),
    owner = await s.login();
  const key = (await issue(admin, ["read"])).credential;
  const other = (await issue(admin, ["read"])).credential;
  const get = async (path: string, who = key) => {
    const r = await request(who, path);
    assert.equal(r.statusCode, 200, r.body);
    return r.json();
  };
  const create = async (subject: string) =>
    (
      await files(s).post("/v1/me/tickets", owner, {
        subject,
        body: "Synthetic",
      })
    ).json().id;
  const a = await create("Alpha"),
    b = await create("Beta");
  await db.query("UPDATE service_changes SET recorded_at='2026-10-10'");
  const first = await get("tickets?limit=1");
  assert.equal(first.items.length, 1);
  const last = await get("tickets?limit=1&after=" + first.next);
  assert.equal(last.next, null);
  assert.deepEqual([first.items[0].id, last.items[0].id], [a, b].sort());
  const count = Number(
    (
      await db.query(
        "SELECT count(*) FROM service_changes c JOIN workspaces w ON c.workspace_id=w.id WHERE w.slug='north'",
      )
    ).rows[0].count,
  );
  const ids = new Set();
  let after = "0";
  for (let i = 0; i < count; i++) {
    const path = "changes?limit=1&after=" + after;
    const [page, replay] = await Promise.all([get(path), get(path, other)]);
    assert.deepEqual(page, replay);
    assert.equal(page.items.length, 1);
    assert.equal(page.more, i < count - 1);
    ids.add(page.items[0].change_id);
    after = page.after;
  }
  assert.equal(ids.size, count);
  assert.deepEqual((await get("changes?after=" + after)).items, []);
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const update = "UPDATE tickets SET priority='high' WHERE id=$1";
    await c.query(update, [a]);
    await db.query(update, [b]);
    const early = await get("changes?after=" + after);
    assert.deepEqual(
      early.items.map((e: { id: string }) => e.id),
      [b],
    );
    await c.query("COMMIT");
    const late = await get("changes?after=" + early.after);
    assert.deepEqual(
      late.items.map((e: { id: string }) => e.id),
      [a],
    );
    assert.ok(
      BigInt(late.items[0].change_id) < BigInt(early.items[0].change_id),
    );
    assert.deepEqual((await get("changes?after=" + after)).items, [
      ...early.items,
      ...late.items,
    ]);
  } finally {
    await c.query("ROLLBACK");
    c.release();
  }
  for (const path of [
    "tickets?limit=51",
    "changes?limit=0",
    "changes?after=-1",
    "users?after=bad",
  ]) {
    assert.equal((await request(key, path)).statusCode, 400);
  }
  assert.equal((await request(key, "tickets", "south")).statusCode, 401);
  assert.equal(
    (await request((await issue(admin, ["note"])).credential, "changes"))
      .statusCode,
    403,
  );
});

test("service reference reads and removals follow publication, retirement and deletion", async (t) => {
  const s = await staged(t);
  const { issue, request } = integration(s);
  const admin = await s.login("admin");
  const key = (await issue(admin, ["read"])).credential;
  const get = async (path: string) => {
    const r = await request(key, path);
    assert.equal(r.statusCode, 200, r.body);
    return r.json();
  };
  const { post } = files(s);
  const { db } = s;
  const article = await publish(s, admin, "Terms", "Published");
  const draft = (
    await post("/v1/agent/articles", admin, {
      category: "General",
      folder: "General",
      title: "Draft",
      body: "Internal",
    })
  ).json();
  assert.ok(draft.id);
  const sql = async (q: string) => (await db.query(q)).rows[0].id;
  const company = await sql(
    "INSERT INTO companies(workspace_id,name) SELECT id,'Example' FROM workspaces WHERE slug='north' RETURNING id",
  );
  await sql(
    "INSERT INTO contacts(workspace_id,name) SELECT id,'Example' FROM workspaces WHERE slug='north' RETURNING id",
  );
  const type = await sql(
    "INSERT INTO ticket_types(workspace_id,name,position,instructions,layout) SELECT id,'Sample',1,'','subject-first' FROM workspaces WHERE slug='north' RETURNING id",
  );
  const field = (
    await db.query(
      `INSERT INTO ticket_fields(workspace_id,type_id,definition) SELECT workspace_id,id,$2 FROM ticket_types WHERE id=$1 RETURNING id`,
      [
        type,
        {
          active: true,
          label: "Version",
          visibility: "public",
          kind: "choice",
          options: [{ label: "Unused", retired: true }, { label: "Current" }],
        },
      ],
    )
  ).rows[0].id;
  for (const resource of [
    "contacts",
    "companies",
    "users",
    "fields",
    "articles",
  ]) {
    const items = (await get(resource)).items;
    assert.ok(items.length);
    assert.deepEqual(await get(resource + "/" + items[0].id), items[0]);
    assert.doesNotMatch(JSON.stringify(items), /Internal|Unused|email|digest/);
  }
  assert.equal((await request(key, "articles/" + draft.id)).statusCode, 404);
  const before = await get("changes");
  assert.ok(!JSON.stringify(before).includes(draft.id));
  await db.query("DELETE FROM companies WHERE id=$1", [company]);
  await db.query("UPDATE ticket_types SET active=false WHERE id=$1", [type]);
  assert.equal(
    (
      await post("/v1/admin/articles", admin, {
        id: article.id,
        version: article.version,
        action: "withdraw",
      })
    ).statusCode,
    200,
  );
  const diff = await get("changes?after=" + before.after);
  assert.deepEqual(
    diff.items.map((e: { id: string }) => e.id),
    [company, field, article.id],
  );
  for (const e of diff.items) {
    assert.equal(e.action, "remove");
    assert.equal((await request(key, e.kind + "/" + e.id)).statusCode, 404);
  }
});

test("service files require current public message, policy, workspace and team access", async (t) => {
  const s = await staged(t);
  const { issue, request } = integration(s);
  const admin = await s.login("admin"),
    owner = await s.login();
  const { post, configure, upload } = files(s);
  const me = (await s.call("GET", "/v1/me", admin)).json();
  const team = (
    await post("/v1/agent/groups", admin, {
      action: "create",
      name: "Desk",
      roster: [{ id: me.id, lead: true }],
    })
  ).json().id;
  const key = (await issue(admin, ["read"], team)).credential;
  const all = (await issue(admin, ["read"])).credential;
  const south = (await issue(await s.login("admin", "south"), ["read"]))
    .credential;
  await configure(admin);
  const doc = await upload(owner, "story.txt", Buffer.from("Example"));
  const note = await upload(admin, "internal.txt", Buffer.from("Staff"));
  const { id } = (
    await post("/v1/me/tickets", owner, {
      subject: "Story",
      body: "Visible",
      documents: [doc.id],
    })
  ).json();
  const url = "tickets/" + id;
  assert.equal(
    (
      await s.call(
        "POST",
        "/v1/agent/" + url + "/notes",
        admin,
        { body: "Private", documents: [note.id] },
        { "if-match": '"1"', "idempotency-key": "note" },
      )
    ).statusCode,
    201,
  );
  const move = async (group: string | null) =>
    s.db.query("UPDATE tickets SET group_id=$2 WHERE id=$1", [id, group]);
  const path = url + "/conversations",
    file = "files/" + doc.id;
  for (const p of [url, path, file])
    assert.equal((await request(key, p)).statusCode, 404);
  await s.db.query(
    "INSERT INTO companies(workspace_id,name) SELECT id,'Example '||n FROM workspaces CROSS JOIN generate_series(1,1001) n WHERE slug='north'",
  );
  await move(team);
  const empty = (await request(key, "changes")).json();
  assert.equal(empty.more, true);
  assert.ok(empty.items.every((e: { kind: string }) => e.kind === "groups"));
  assert.equal(
    (await request(key, "changes?after=" + empty.after)).json().items[0].id,
    id,
  );
  for (const p of ["users", "contacts", "companies"])
    assert.equal((await request(key, p)).statusCode, 403);
  assert.equal((await request(key, "groups/" + team)).json().name, "Desk");
  for (const k of [key, all]) {
    const messages = await request(k, path);
    assert.equal(messages.json().items[0].documents[0].id, doc.id);
    assert.equal(messages.json().items.length, 1);
    assert.doesNotMatch(messages.body, /Private|internal|digest/);
    assert.equal((await request(k, file)).body, "Example");
    assert.equal((await request(k, "files/" + note.id)).statusCode, 404);
  }
  assert.equal((await request(south, file, "south")).statusCode, 404);
  const before = (await request(key, "changes")).json();
  assert.doesNotMatch(
    JSON.stringify(before),
    /Private|Visible|internal|users|contacts/,
  );
  await configure(admin, "off");
  assert.equal((await request(key, file)).statusCode, 404);
  assert.doesNotMatch((await request(key, path)).body, /story.txt/);
  await configure(admin);
  await move(null);
  const after = (await request(key, "changes?after=" + before.after)).json();
  assert.deepEqual(
    after.items.map((e: { action: string }) => e.action),
    ["refresh", "refresh", "remove"],
  );
  for (const p of [url, path, file])
    assert.equal((await request(key, p)).statusCode, 404);
});
