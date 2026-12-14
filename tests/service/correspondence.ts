import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { staged } from "./session.ts";
import { integration } from "./client.ts";
import { files } from "./documents.ts";
import { inbound } from "./mailbox-fixture.ts";
import { due } from "./email.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { localSender } from "../../app/mail/simulator.ts";
import { parseMail } from "../../app/mail/provider.ts";
import { fetchNext, localReader } from "../../app/mail/inbound.ts";
import { threadNext } from "../../app/mail/threading.ts";
import { dispatchNotice } from "../../app/notifications.ts";
import {
  prepareReferences,
  deliverReference,
} from "../../app/integration/delivery.ts";
import { runNext } from "../../app/schedule/queue.ts";
import { executeWaiting } from "../../app/schedule/apply.ts";

type Session = Awaited<ReturnType<typeof staged>>;
const path = "/v1/agent/tickets/";
const subs = "/v1/admin/subscriptions";
const future = () => new Date(Date.now() + 3 * 3600000);
const headers = (v: number) => ({
  "if-match": '"' + v + '"',
  "idempotency-key": randomUUID(),
});
async function ok(response: ReturnType<Session["call"]>) {
  const r = await response;
  assert.ok(r.statusCode >= 200 && r.statusCode < 300, r.body);
  return r.json();
}
export async function interrupt(s: Session) {
  const { db, call, login, store } = s;
  const { post, configure, upload } = files(s);
  const { issue, manage, request } = integration(s);
  const admin = await login("admin"),
    staff = await login("agent"),
    owner = await login();
  const me = (cookie: string) => ok(call("GET", "/v1/me", cookie));
  const { workspace_id: w, id: lead } = await me(admin),
    { id: agent } = await me(staff);
  const team = (
    await ok(
      post("/v1/agent/groups", admin, {
        action: "create",
        name: "Operations",
        roster: [
          { id: lead, lead: true },
          { id: agent, lead: false },
        ],
      }),
    )
  ).id;
  await ok(
    post("/v1/admin/staff-access", admin, {
      id: agent,
      scope: "restricted",
      version: 1,
      unassigned: true,
      outside: false,
    }),
  );
  await ok(
    post("/v1/agent/alerts", staff, { assignments: true, replies: false }),
  );
  await configure(admin);
  const reader = await issue(admin, ["read"], team);
  const { id: subscription } = await ok(
    post(subs, admin, {
      action: "subscribe",
      client_id: reader.id,
      kind: "tickets",
      destination: "local-events",
    }),
  );
  const alias = "requests@north.example";
  await ok(
    post("/v1/admin/mailboxes", admin, {
      action: "register",
      address: "counter@north.example",
      sender: alias,
      aliases: [alias],
      group_id: team,
    }),
  );
  await ok(
    post("/v1/admin/schedule/rules", admin, {
      kind: "remind",
      hours: 2,
      enabled: true,
      revision: 0,
    }),
  );
  const portalFile = (
    await upload(owner, "public.txt", Buffer.from("Portal copy"))
  ).id;
  const { id: portal } = await ok(
    post("/v1/me/tickets", owner, {
      subject: "Portal exchange",
      body: "Please review",
      documents: [portalFile],
    }),
  );
  await ok(
    call(
      "PATCH",
      path + portal,
      admin,
      { group_id: team, assignee_id: agent },
      headers(1),
    ),
  );
  const grant = (
    await ok(post("/v1/documents/" + portalFile + "/grant", staff, {}))
  ).grant_id;
  const privateFile = (
    await upload(staff, "private.txt", Buffer.from("STAFF ONLY"))
  ).id;
  await ok(
    call(
      "POST",
      path + portal + "/notes",
      staff,
      { body: "Internal marker", documents: [privateFile] },
      headers(2),
    ),
  );
  await ok(
    call(
      "POST",
      path + portal + "/replies",
      staff,
      { body: "Portal reply" },
      headers(3),
    ),
  );
  assert.equal(
    (await request(reader.credential, "files/" + portalFile)).body,
    "Portal copy",
  );
  assert.equal(
    (await request(reader.credential, "files/" + privateFile)).statusCode,
    404,
  );
  await ok(
    call(
      "PATCH",
      path + portal,
      admin,
      { group_id: null, assignee_id: null },
      headers(4),
    ),
  );
  assert.equal(
    (await call("GET", "/v1/documents/" + grant, staff)).statusCode,
    404,
  );
  const incoming = await inbound(s, alias, {
    headers: ['Content-Type: multipart/mixed; boundary="section"'],
    text: [
      "--section",
      "Content-Type: text/plain",
      "",
      "Incoming request",
      "--section",
      "Content-Type: text/plain",
      "Content-Disposition: attachment; filename=inbound.txt",
      "",
      "Mail copy",
      "--section--",
      "",
    ].join("\r\n"),
  });
  assert.equal((await incoming.emit()).statusCode, 202);
  assert.equal(
    (await fetchNext(db, localReader(db), 3000, store))?.state,
    "ready",
  );
  const mail = (await threadNext(db))?.ticketId;
  assert.ok(mail);
  const incomingFile = (await ok(call("GET", path + mail, staff))).messages[0]
    .documents[0].id;
  const outgoingFile = (
    await upload(staff, "answer.txt", Buffer.from("Reply copy"))
  ).id;
  const body = "Mail reply";
  const { approval } = await ok(
    call(
      "POST",
      path + mail + "/audience",
      staff,
      { body, cc: ["copy@north.example"], documents: [outgoingFile] },
      headers(1),
    ),
  );
  await ok(
    call(
      "POST",
      path + mail + "/replies",
      staff,
      { body, approval },
      headers(1),
    ),
  );
  await ok(
    call("PATCH", path + mail, staff, { status: "pending" }, headers(2)),
  );
  const {
    rows: [job],
  } = await db.query("SELECT due_at FROM delayed_actions");
  assert.ok(job.due_at.getTime() > Date.now());
  const provider = localSender(db);
  const accepted = await dispatch(
    db,
    {
      async send(key, data) {
        await provider.send(key, data);
        throw Error("Lost mail acknowledgement");
      },
    },
    store,
  );
  assert.equal(accepted?.state, "uncertain");
  assert.ok(await prepareReferences(db));
  assert.equal(await deliverReference(db, "lost"), "queued");
  await ok(
    post(subs, admin, { action: "pause", id: subscription, version: 1 }),
  );
  await db.query(
    "UPDATE workspaces SET mail_paused=true,actions_paused=true WHERE id=$1",
    [w],
  );
  await configure(admin, "off");
  await due(db);
  await db.query("UPDATE change_deliveries SET due=now()");
  assert.equal(await dispatch(db, provider, store), null);
  assert.equal(await dispatchNotice(db), null);
  assert.equal(await deliverReference(db), null);
  assert.equal(await runNext(db, w, executeWaiting, future), null);
  assert.equal(
    (await request(reader.credential, "files/" + incomingFile)).statusCode,
    404,
  );
  const retired = await issue(admin, ["read"]);
  await ok(manage(admin, { action: "revoke", id: retired.id, version: 1 }));
  // Keep IDs only. The formerly registered reader must be rotated before resuming.
  return {
    w,
    team,
    subscription,
    portal,
    portalFile,
    privateFile,
    mail,
    incomingFile,
    outgoingFile,
    reader: reader.id,
    retired: retired.id,
  };
}

export type Checkpoint = Awaited<ReturnType<typeof interrupt>>;
export async function roles(
  s: Session,
  ids: Checkpoint,
  reader: string,
  enabled: boolean,
) {
  const { login, call } = s;
  const admin = await login("admin"),
    staff = await login("agent"),
    owner = await login(),
    south = await login("admin", "south");
  const { request } = integration(s);
  for (const [ticket, allowed] of [
    [ids.mail, true],
    [ids.portal, false],
  ] as const) {
    assert.equal(
      (await call("GET", path + ticket, staff)).statusCode,
      allowed ? 200 : 404,
    );
    assert.equal((await call("GET", path + ticket, admin)).statusCode, 200);
    assert.equal((await call("GET", path + ticket, south)).statusCode, 404);
    assert.equal((await call("GET", path + ticket, owner)).statusCode, 403);
    assert.equal(
      (await request(reader, "tickets/" + ticket)).statusCode,
      allowed ? 200 : 404,
    );
  }
  const portal = await call("GET", "/v1/me/tickets/" + ids.portal, owner);
  assert.match(portal.body, /Portal reply/);
  assert.doesNotMatch(portal.body, /Internal marker|private.txt|STAFF ONLY/);
  assert.equal(
    (await call("GET", "/v1/me/tickets/" + ids.mail, owner)).statusCode,
    404,
  );
  for (const id of [ids.privateFile, ids.portalFile])
    assert.equal((await request(reader, "files/" + id)).statusCode, 404);
  for (const id of [ids.incomingFile, ids.outgoingFile])
    assert.equal(
      (await request(reader, "files/" + id)).statusCode,
      enabled ? 200 : 404,
    );
  const timeline = await request(
    reader,
    "tickets/" + ids.mail + "/conversations",
  );
  assert.equal(timeline.json().items.length, 2);
  assert.equal((await request(reader, "tickets", "south")).statusCode, 401);
  assert.equal(
    (
      await request(
        reader,
        "tickets/" + ids.mail + "/notes",
        "north",
        { body: "Denied" },
        headers(3),
      )
    ).statusCode,
    403,
  );
  const changes = (await request(reader, "changes")).json().items;
  assert.equal(
    changes.findLast((e: { id: string }) => e.id === ids.portal).action,
    "remove",
  );
  assert.ok(!JSON.stringify(changes).includes("Internal marker"));
  assert.equal(
    (
      await s.db.query(
        "SELECT * FROM integration_clients WHERE id=$1 AND revoked_at IS NOT NULL AND digest IS NULL",
        [ids.retired],
      )
    ).rowCount,
    1,
  );
  return { admin, staff };
}
export async function resume(s: Session, ids: Checkpoint) {
  const { db, login, call, store } = s;
  const { post, configure } = files(s);
  const admin = await login("admin");
  const rotated = await integration(s).manage(admin, {
    action: "rotate",
    id: ids.reader,
    version: 1,
    days: 1,
  });
  assert.equal(rotated.statusCode, 200);
  const reader = rotated.json().credential;
  await roles(s, ids, reader, false);
  const before = (await db.query("SELECT send_key FROM simulated_deliveries"))
    .rows;
  assert.equal(before.length, 1);
  assert.equal(
    (await db.query("SELECT * FROM local_change_receipts")).rowCount,
    1,
  );
  await configure(admin);
  await ok(
    post(subs, admin, { action: "resume", id: ids.subscription, version: 2 }),
  );
  const uncertain = (
    await db.query("SELECT event_id FROM local_change_receipts")
  ).rows[0];
  assert.equal(
    (
      await ok(
        post(subs, admin, {
          action: "reconcile",
          id: ids.subscription,
          version: 3,
          event_id: uncertain.event_id,
        }),
      )
    ).state,
    "delivered",
  );
  await db.query(
    "UPDATE workspaces SET mail_paused=false,actions_paused=false WHERE id=$1",
    [ids.w],
  );
  assert.equal((await dispatchNotice(db))?.state, "suppressed");
  assert.equal(await dispatchNotice(db), null);
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await dispatch(db, localSender(db), store))?.state,
      "accepted",
    );
  assert.equal(await dispatch(db, localSender(db), store), null);
  const { rows } = await db.query(
    "SELECT send_key,raw FROM simulated_deliveries",
  );
  assert.equal(rows.length, 2);
  assert.ok(rows.some((r) => r.send_key === before[0].send_key));
  for (const row of rows) {
    assert.doesNotMatch(row.raw, /Internal marker|private.txt|STAFF ONLY/);
    const mail = await parseMail(row.raw);
    assert.equal(mail.attachments.length, 1);
    assert.equal(
      Buffer.from(mail.attachments[0].content as ArrayBuffer).toString(),
      "Reply copy",
    );
  }
  assert.equal(await runNext(db, ids.w, executeWaiting, future), "done");
  assert.equal(await runNext(db, ids.w, executeWaiting, future), null);
  assert.equal((await db.query("SELECT * FROM action_effects")).rowCount, 1);
  for (let i = 0; i < 30 && (await prepareReferences(db)); i++) {}
  assert.equal(await prepareReferences(db), false);
  for (let i = 0; i < 50 && (await deliverReference(db)); i++) {}
  const events = await db.query("SELECT payload FROM local_change_receipts");
  assert.ok(
    events.rows.some(
      (r) => r.payload.id === ids.portal && r.payload.action === "remove",
    ),
  );
  assert.doesNotMatch(
    JSON.stringify(events.rows),
    /private.txt|STAFF ONLY|body|Internal marker/,
  );
  assert.equal(
    (await db.query("SELECT * FROM change_deliveries WHERE state='delivered'"))
      .rowCount,
    events.rowCount,
  );
  assert.equal(
    (await db.query("SELECT * FROM change_deliveries WHERE state<>'delivered'"))
      .rowCount,
    0,
  );
  const { staff } = await roles(s, ids, reader, true);
  assert.equal((await ok(call("GET", path + ids.mail, staff))).follow_up, true);
  return {
    deliveries: rows.length,
    events: events.rowCount,
    reminders: 1,
    suppressed: 1,
  };
}
