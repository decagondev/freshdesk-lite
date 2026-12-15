import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { syncDesk } from "./tracker-sync.ts";

test("mapped states require explicit approval, enforce ordering and cannot echo back", async (t) => {
  const s = await staged(t);
  const { view, receive, act, agent, install } = await syncDesk(s);
  const status = {
    kind: "status",
    sequence: 7,
    status: "waiting",
    id: randomUUID(),
  };
  assert.equal((await receive(status, agent)).statusCode, 403);
  assert.equal(
    (await receive(status, await s.login("admin", "south"))).statusCode,
    404,
  );
  assert.equal((await receive(status)).json().state, "received");
  assert.equal((await receive(status)).json().state, "duplicate");
  assert.equal(
    (await receive({ kind: "status", sequence: 3, status: "done" })).json()
      .state,
    "stale",
  );
  assert.equal((await view()).status, "open");
  assert.equal((await act({ action: "pull", sequence: 3 })).statusCode, 409);
  const pull = () => act({ action: "pull", sequence: 7 }, agent, "pull");
  assert.equal((await pull()).statusCode, 200);
  assert.equal((await pull()).json().event, status.id);
  assert.equal((await view()).status, "pending");
  assert.equal(
    (await act({ action: "pull", sequence: 7, version: 2 })).statusCode,
    409,
  );
  assert.equal(
    (await act({ action: "push", sequence: 7, version: 2 })).statusCode,
    409,
  );
  await receive({ kind: "status", sequence: 8, status: "done" });
  const push = await act({ action: "push", sequence: 8, version: 2 });
  assert.equal(push.statusCode, 200, push.body);
  assert.equal((await view()).sync.latest.status, "waiting");
  assert.equal(
    (
      await receive({
        origin: "desk",
        kind: "status",
        sequence: 10,
        status: "waiting",
        id: push.json().event,
      })
    ).json().state,
    "echo",
  );
  assert.equal(
    (await act({ action: "pull", sequence: 9, version: 2 })).statusCode,
    409,
  );
  await act({ action: "toggle", enabled: false, version: 2 });
  await receive({ kind: "status", sequence: 10, status: "done" });
  assert.equal((await view()).sync.latest, null);
  assert.equal(
    (await act({ action: "pull", sequence: 10, version: 2 })).statusCode,
    409,
  );
  await act({ action: "toggle", enabled: true, version: 2 });
  assert.equal(
    (await act({ action: "pull", sequence: 10, version: 2 })).statusCode,
    200,
  );
  assert.equal((await view()).status, "resolved");
  assert.equal((await view()).messages.length, 1);
  await install(false);
  assert.equal((await view()).sync, null);
  assert.equal(
    (await act({ action: "push", sequence: 10, version: 3 })).statusCode,
    409,
  );
});
test("private events stay withheld and a reviewed comment produces just one private note, with no echo", async (t) => {
  const s = await staged(t);
  const { receive, act, view, customer, admin, first, agent } =
    await syncDesk(s);
  const hidden = {
    kind: "comment",
    id: randomUUID(),
    private: true,
    comment: "Withheld",
  };
  assert.equal((await receive(hidden)).json().state, "private");
  assert.equal(
    (await receive({ ...hidden, private: false })).json().state,
    "duplicate",
  );
  assert.equal((await view()).sync.comments, null);
  assert.equal(
    (await s.db.query("SELECT * FROM tracker_events WHERE comment='Withheld'"))
      .rowCount,
    0,
  );
  const event = {
    kind: "comment",
    id: randomUUID(),
    private: false,
    comment: "An investigation",
  };
  await receive(event);
  const input = {
    action: "preview",
    direction: "to_note",
    selected: event.id,
    excerpt: "Safe excerpt",
  };
  assert.equal((await act({ ...input, selected: hidden.id })).statusCode, 409);
  const review = (await act(input)).json();
  const share = { action: "share", review: review.id };
  assert.equal((await act(share, admin)).statusCode, 409);
  const result = await act(share, agent, "post");
  assert.equal(result.statusCode, 200, result.body);
  assert.deepEqual((await act(share, agent, "post")).json(), result.json());
  const ticket = await view();
  assert.equal(ticket.messages[1].visibility, "private");
  assert.equal(ticket.messages[1].body, "Safe excerpt");
  assert.equal(ticket.sync.comments, null);
  assert.equal(
    (
      await act({
        ...input,
        version: 2,
        direction: "to_tracker",
        selected: ticket.messages[1].id,
      })
    ).statusCode,
    409,
  );
  assert.doesNotMatch(
    (await s.call("GET", "/v1/me/tickets/" + first.id, customer)).body,
    /Safe excerpt|investigation|Withheld/,
  );
  assert.equal(
    (await s.db.query("SELECT * FROM tracker_receipts")).rowCount,
    1,
  );
  assert.equal((await s.db.query("SELECT * FROM mail_outbox")).rowCount, 0);
});
