import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { inbound } from "./mailbox-fixture.ts";
test("Unique aliases bind a workspace and mailbox through default group retirement and replay", async (t) => {
  const s = await staged(t);
  const { db, login, call } = s;
  const north = await login("admin"),
    south = await login("admin", "south"),
    agent = await login("agent");
  const post = (
    user: string,
    data: Record<string, unknown>,
    key: string = randomUUID(),
    path = "/v1/admin/mailboxes",
  ) => call("POST", path, user, data, { "idempotency-key": key });
  const primary = "sales@north.example",
    alias = "orders@north.example";
  const body = {
    action: "register",
    address: primary,
    sender: alias,
    aliases: [alias],
    group_id: null,
  };
  assert.equal((await post(agent, body)).statusCode, 403);
  assert.equal(
    (await post(north, { ...body, sender: "unlisted@north.example" }))
      .statusCode,
    422,
  );
  assert.equal(
    (await post(north, { ...body, aliases: [alias, alias.toUpperCase()] }))
      .statusCode,
    422,
  );
  for (const [user, name] of [
    [north, "north"],
    [south, "south"],
  ]) {
    const address = "sales@" + name + ".example",
      sender = "orders@" + name + ".example";
    const peer = (await call("GET", "/v1/me", user)).json();
    const team = { name: "Inbound", roster: [{ id: peer.id, lead: true }] };
    const path = "/v1/agent/groups";
    const group = (
      await post(user, { ...team, action: "create" }, randomUUID(), path)
    ).json();
    const plan = {
      ...body,
      address,
      sender,
      aliases: [sender.toUpperCase()],
      group_id: group.id,
    };
    for (let n = 0; n < 2; n++)
      assert.equal((await post(user, plan, "register")).statusCode, 200);
    if (user === north) {
      assert.equal(
        (
          await post(south, {
            ...plan,
            group_id: null,
            address: "sale@south.example",
          })
        ).statusCode,
        409,
      );
      assert.equal(
        (
          await post(south, {
            ...plan,
            address: "sale@south.example",
            sender: "sale@south.example",
            aliases: [],
          })
        ).statusCode,
        422,
      );
    }
    const first = await inbound(s, sender.toUpperCase());
    const ticket = (await first.process())?.ticketId;
    const check = async (id?: string) =>
      (
        await db.query(
          "SELECT workspace_id,group_id,mailbox FROM tickets WHERE id=$1",
          [id],
        )
      ).rows[0];
    assert.deepEqual(await check(ticket), {
      workspace_id: peer.workspace_id,
      group_id: group.id,
      mailbox: address,
    });
    const queued = await inbound(s, address);
    assert.equal((await queued.emit()).statusCode, 202);
    assert.equal(
      (
        await post(
          user,
          { ...group, ...team, action: "update", active: false },
          randomUUID(),
          path,
        )
      ).statusCode,
      200,
    );
    const second = await queued.process();
    assert.deepEqual(await check(second?.ticketId), {
      workspace_id: peer.workspace_id,
      group_id: null,
      mailbox: address,
    });
    const follow = await inbound(s, address, {
      headers: ["In-Reply-To: " + first.internetId],
    });
    assert.equal((await follow.process())?.ticketId, ticket);
    assert.equal((await check(ticket)).mailbox, address);
    const disable = {
      action: "update",
      address,
      version: 1,
      active: false,
      group_id: null,
    };
    assert.equal((await post(user, disable)).statusCode, 200);
    assert.equal((await post(user, disable)).statusCode, 409);
    assert.equal((await (await inbound(s, sender)).emit()).statusCode, 503);
    assert.equal((await first.emit()).statusCode, 202);
    assert.equal((await check(ticket)).mailbox, address);
  }
  assert.equal((await db.query("SELECT * FROM tickets")).rowCount, 4);
  assert.equal((await db.query("SELECT * FROM inbound_mail")).rowCount, 6);
});
