import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, access, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tx } from "../../app/database.ts";
import type { Actor } from "../../app/identity.ts";
import type { Command } from "../../app/commands.ts";
import {
  reserve,
  complete,
  stagedBytes,
  cleanup,
} from "../../app/files/objects.ts";
import {
  localObjects,
  digest,
  maxBytes,
  type ObjectStore,
} from "../../app/files/storage.ts";
import { staged } from "./session.ts";

test("private storage survives interrupted publication, verifies retries and retains linked objects", async (t) => {
  const { db, call, login } = await staged(t);
  const root = await mkdtemp(join(tmpdir(), "desk-objects-"));
  const store = localObjects(root);
  const owner = await login();
  const user = async (cookie: string) => {
    const id = (await call("GET", "/v1/me", cookie)).json().id;
    return (await db.query<Actor>("SELECT * FROM members WHERE id=$1", [id]))
      .rows[0];
  };
  const north = await user(owner),
    south = await user(await login("requester", "south")),
    agent = await user(await login("agent"));
  const w = north.workspace_id;
  const run = <T>(actor: Actor, work: (ctx: Command) => Promise<T>) =>
    tx(db, (c) => work({ c, user: actor, trace: randomUUID() }));
  const bytes = Buffer.from("A synthetic upload");
  const input = {
    name: "memo.txt",
    mime: "text/plain",
    bytes: bytes.length,
    digest: digest(bytes),
  };
  const ids: string[] = [];
  t.after(async () => {
    for (const id of ids) await store.discard({ workspace_id: w, id });
    await rmdir(join(root, w));
    await rmdir(root);
  });
  const start = async () => {
    const row = await run(north, (ctx) => reserve(ctx, input));
    ids.push(row.id);
    return row.id;
  };
  const put = (
    id: string,
    data = bytes,
    adapter: ObjectStore = store,
    actor = north,
  ) => run(actor, (ctx) => complete(ctx, id, data, adapter));
  const read = (id: string, actor = north) =>
    tx(db, (c) => stagedBytes(c, actor.workspace_id, actor.id, id, store));
  const id = await start();
  await assert.rejects(
    run(north, (ctx) => reserve(ctx, { ...input, bytes: maxBytes + 1 })),
  );
  await assert.rejects(
    run(north, (ctx) => reserve(ctx, { ...input, name: "../outside" })),
  );
  await assert.rejects(put(id, Buffer.alloc(bytes.length)), /digest/);
  await assert.rejects(put(id, bytes, store, south), /Not found/);
  await assert.rejects(put(id, bytes, store, agent), /Not found/);
  const file = join(root, w, id);
  const interrupted = {
    ...store,
    async publish(info: Parameters<ObjectStore["publish"]>[0], bytes: Buffer) {
      await store.publish(info, bytes);
      throw Error("Simulated interruption");
    },
  };
  await assert.rejects(put(id, bytes, interrupted), /interruption/);
  await access(file);
  await assert.rejects(read(id), /Not found/);
  const [a, b] = await Promise.all([put(id), put(id)]);
  assert.deepEqual(a, b);
  assert.equal(
    (
      await db.query(
        "SELECT * FROM audit_events WHERE event='object.completed' AND target_id=$1",
        [id],
      )
    ).rowCount,
    1,
  );
  assert.deepEqual(await read(id), bytes);
  await assert.rejects(read(id, south), /Not found/);
  await assert.rejects(read(id, agent), /Not found/);
  assert.equal(
    (await call("GET", "/private-objects/" + w + "/" + id, owner)).statusCode,
    404,
  );
  const ticket = await call(
    "POST",
    "/v1/me/tickets",
    owner,
    { subject: "Files", body: "Memo" },
    { "idempotency-key": "ticket" },
  );
  const {
    rows: [message],
  } = await db.query("SELECT id FROM messages WHERE ticket_id=$1", [
    ticket.json().id,
  ]);
  await db.query("UPDATE private_objects SET message_id=$1 WHERE id=$2", [
    message.id,
    id,
  ]);
  const partial = await start(),
    expired = await start();
  await writeFile(join(root, w, partial + ".part"), "incomplete");
  await assert.rejects(read(partial), /Not found/);
  await put(expired);
  await writeFile(join(root, w, expired), Buffer.alloc(bytes.length));
  await assert.rejects(read(expired), /unavailable/);
  const fresh = await start();
  await db.query(
    "UPDATE private_objects SET expires_at=now()-interval '1 second' WHERE id<>$1",
    [fresh],
  );
  await assert.rejects(read(expired), /Not found/);
  await assert.rejects(put(partial), /Not found/);
  assert.equal(await cleanup(db, south.workspace_id, store), 0);
  assert.equal(await cleanup(db, w, store), 2);
  assert.equal(await cleanup(db, w, store), 0);
  await assert.rejects(access(join(root, w, partial + ".part")));
  await assert.rejects(access(join(root, w, expired)));
  assert.deepEqual(await store.read({ ...input, workspace_id: w, id }), bytes);
  assert.equal((await db.query("SELECT * FROM private_objects")).rowCount, 2);
});
