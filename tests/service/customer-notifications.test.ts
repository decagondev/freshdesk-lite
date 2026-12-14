import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { emailTicket } from "./email.ts";
import { dispatchNotice } from "../../app/notifications.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { localSender } from "../../app/mail/simulator.ts";
const path = "/v1/admin/notifications";
const key = () => ({ "idempotency-key": randomUUID() });
const request = { subject: "Sensitive subject", body: "Private request text" };

test("Customer matrix has exactly one eligible recipient per public action across retries", async (t) => {
  const { db, call, login } = await staged(t);
  const agent = await login("agent"),
    admin = await login("admin"),
    person = await login();
  const who = (await call("GET", "/v1/me", agent)).json().id;
  const create = async (cookie: string) =>
    call("POST", "/v1/me/tickets", cookie, request, key());
  await create(person);
  assert.equal(
    (await call("POST", path, agent, { enabled: true }, key())).statusCode,
    403,
  );
  assert.equal(
    (await call("POST", path, admin, { enabled: true }, key())).statusCode,
    200,
  );
  await create(await login("requester", "south"));
  const ledger = async () =>
    (await db.query("SELECT kind FROM notification_events ORDER BY created_at"))
      .rows;
  assert.equal((await ledger()).length, 0);
  const actual: {
    action: string;
    kind: string | null;
    to: string[];
    replyJobs: number;
  }[] = [];
  async function record(action: string, doIt: () => Promise<unknown>) {
    const n = (await ledger()).length;
    const before = (await db.query("SELECT * FROM simulated_deliveries")).rows
      .length;
    await doIt();
    const events = (await ledger()).slice(n);
    assert.ok(events.length <= 1);
    await Promise.all([dispatchNotice(db), dispatchNotice(db)]);
    assert.equal(await dispatchNotice(db), null);
    const jobs = await db.query(
      "SELECT payload FROM simulated_deliveries ORDER BY send_key",
    );
    assert.ok(jobs.rows.length - before <= 1);
    const notices = (
      await db.query(
        `SELECT d.payload FROM simulated_deliveries d JOIN notification_outbox o ON d.send_key=o.id::text JOIN notification_events e ON (e.workspace_id,e.id)=(o.workspace_id,o.event_id) ORDER BY e.created_at`,
      )
    ).rows;
    const to = notices.slice(before).map((n) => n.payload.to);
    assert.doesNotMatch(
      JSON.stringify(notices),
      /Sensitive|Private|staff secret|reply content|@south/,
    );
    const mail = await db.query(
      "SELECT * FROM mail_outbox WHERE state='queued'",
    );
    actual.push({
      action,
      kind: events[0]?.kind ?? null,
      to,
      replyJobs: mail.rows.length,
    });
  }
  let id = "";
  const retry = async (
    method: "POST" | "PATCH",
    url: string,
    cookie: string,
    body: Record<string, unknown>,
    v = 1,
  ) => {
    const headers = { ...key(), "if-match": '"' + v + '"' };
    const once = await call(method, url, cookie, body, headers);
    assert.ok(once.statusCode < 300, once.body);
    assert.deepEqual(
      (await call(method, url, cookie, body, headers)).json(),
      once.json(),
    );
    return once.json().id;
  };
  await record("receipt", async () => {
    id = await retry("POST", "/v1/me/tickets", person, request);
  });
  const url = "/v1/agent/tickets/" + id;
  await record("assign", () =>
    retry("PATCH", url, agent, { assignee_id: who }),
  );
  await record("note", () =>
    retry("POST", url + "/notes", agent, { body: "staff secret" }, 2),
  );
  await record("reply", () =>
    retry("POST", url + "/replies", agent, { body: "reply content" }, 3),
  );
  await record("resolution", () =>
    retry("PATCH", url, agent, { status: "resolved" }, 4),
  );
  await record("customer reply", () =>
    retry("POST", "/v1/me/tickets/" + id + "/replies", person, {
      body: "Another detail",
    }),
  );
  await db.query(
    "INSERT INTO mail_suppression(workspace_id,recipient,reason) SELECT workspace_id,email,'bounce' FROM members WHERE email='requester@north.example'",
  );
  await record("suppressed", () =>
    retry("PATCH", url, agent, { status: "resolved" }, 6),
  );
  let email = "";
  await record("email intake", async () => {
    email = await emailTicket(db);
  });
  await record("email response", () =>
    retry("POST", "/v1/agent/tickets/" + email + "/replies", agent, {
      body: "Response",
    }),
  );
  assert.deepEqual(
    actual,
    JSON.parse(
      readFileSync(
        new URL("../../evals/customer-notifications.json", import.meta.url),
        "utf8",
      ),
    ),
  );
  await dispatch(db, localSender(db));
  const sent = (
    await db.query(
      "SELECT payload->>'to' AS recipient FROM simulated_deliveries",
    )
  ).rows;
  assert.equal(sent.length, 5);
  assert.equal(
    sent.filter((s) => s.recipient === "maya@north.example").length,
    2,
  );
});
test("Pause, late suppression and disable are checked before simulated delivery", async (t) => {
  const { db, login, call } = await staged(t);
  const person = await login(),
    admin = await login("admin");
  const set = (enabled: boolean) =>
    call("POST", path, admin, { enabled }, key());
  await set(true);
  await call("POST", "/v1/me/tickets", person, request, key());
  await db.query("UPDATE workspaces SET mail_paused=true");
  assert.equal(await dispatchNotice(db), null);
  await db.query("UPDATE workspaces SET mail_paused=false");
  await db.query(
    "INSERT INTO mail_suppression(workspace_id,recipient,reason) SELECT workspace_id,email,'complaint' FROM members WHERE email='requester@north.example'",
  );
  assert.equal((await dispatchNotice(db))?.state, "suppressed");
  await db.query("DELETE FROM mail_suppression");
  await call("POST", "/v1/me/tickets", person, request, key());
  await set(false);
  await set(true);
  assert.equal(await dispatchNotice(db), null);
  assert.equal(
    (await db.query("SELECT * FROM simulated_deliveries")).rowCount,
    0,
  );
});
