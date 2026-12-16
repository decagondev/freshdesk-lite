import type { Pool } from "pg";
import type { ObjectStore } from "../../app/files/storage.ts";
import { randomBytes } from "node:crypto";
import type { Diagnostic } from "../../app/diagnostics.ts";
import type { TestContext } from "node:test";
import { strict as assert } from "node:assert";
import { empty } from "./fixture.ts";
import { service, type CaseTools } from "../../app/server.ts";
import { migrate } from "../../app/database.ts";
import { seed } from "../../ops/seed.ts";
import type { LoginMail } from "../../app/identity.ts";

export async function staged(
  t: TestContext,
  store?: ObjectStore,
  restored?: Pool,
  presenceTime?: () => number,
  cases: CaseTools = {},
) {
  const files = new Map<string, Buffer>();
  store ??= {
    async publish(k, bytes) {
      files.set(k.workspace_id + "/" + k.id, Buffer.from(bytes));
    },
    async read(k) {
      const bytes = files.get(k.workspace_id + "/" + k.id);
      if (!bytes) throw Error("Missing test object");
      return Buffer.from(bytes);
    },
    async discard(k) {
      files.delete(k.workspace_id + "/" + k.id);
    },
  };
  const db = restored ?? (await empty(t));
  if (!restored) {
    await migrate(db);
    await seed(db);
  }
  const mailbox: LoginMail[] = [];
  const records: Diagnostic[] = [];
  const localMailKey = randomBytes(32);
  const app = service(
    db,
    "test",
    async (m) => {
      mailbox.push(m);
    },
    (entry) => records.push(entry),
    localMailKey,
    store,
    presenceTime,
    cases,
  );
  t.after(() => app.close());
  function call(
    method: "POST" | "GET" | "DELETE" | "PATCH",
    url: string,
    cookie = "",
    payload?: Record<string, unknown>,
    headers: Record<string, string> = {},
  ) {
    return app.inject({
      method,
      url,
      payload: method === "GET" ? undefined : (payload ?? {}),
      headers: { cookie, ...headers },
    });
  }
  async function login(
    role = "requester",
    workspace = "north",
    email = role + "@" + workspace + ".example",
  ) {
    const target = { workspace, email };
    assert.equal((await call("POST", "/v1/login", "", target)).statusCode, 202);
    const message = mailbox.findLast(
      (m) => m.workspace === workspace && m.email === email,
    );
    assert.ok(message);
    const res = await call("POST", "/v1/verify", "", { ...message });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().role, role);
    assert.equal(res.json().workspace, workspace);
    return res.headers["set-cookie"]!.toString().split(";")[0];
  }
  return { store, localMailKey, db, app, call, login, mailbox, records };
}
