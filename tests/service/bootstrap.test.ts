import test from "node:test";
import assert from "node:assert/strict";
import { empty } from "./fixture.ts";
import { migrate } from "../../app/database.ts";
import { service } from "../../app/server.ts";
import { seed } from "../../ops/seed.ts";

test("readiness and repeatable setup from empty Postgres", async (t) => {
  const db = await empty(t);
  const app = service(db, "test-commit");
  t.after(() => app.close());
  const probe = () => app.inject("/ready");
  assert.equal((await probe()).statusCode, 503);
  await migrate(db);
  await seed(db);
  const initial = (await db.query("SELECT * FROM members ORDER BY id")).rows;
  for (let i = 0; i < 2; i++) {
    await migrate(db);
    await seed(db);
  }
  assert.deepEqual(
    (await db.query("SELECT * FROM members ORDER BY id")).rows,
    initial,
  );
  const response = await probe();
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { ready: true, build: "test-commit" });
  assert.equal(initial.length, 6);
  for (const slug of ["north", "south"]) {
    const members = (
      await db.query(
        "SELECT m.* FROM members m JOIN workspaces w ON w.id=m.workspace_id WHERE w.slug=$1 ORDER BY role",
        [slug],
      )
    ).rows;
    assert.deepEqual(
      members.map((m) => m.role),
      ["admin", "agent", "requester"],
    );
    assert.ok(members.every((m) => m.email.endsWith("@" + slug + ".example")));
  }
  await db.query(
    "UPDATE schema_migrations SET checksum='drift' WHERE name='001_workspaces.sql'",
  );
  assert.equal((await probe()).statusCode, 503);
  await assert.rejects(migrate(db), /Changed migration/);
});
