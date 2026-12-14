import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { emailTicket, due } from "./email.ts";
import { inbound } from "./mailbox-fixture.ts";
import { mailbox, parseMail } from "../../app/mail/provider.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { localSender } from "../../app/mail/simulator.ts";
import { fetchNext, localReader } from "../../app/mail/inbound.ts";
import { threadNext } from "../../app/mail/threading.ts";

const fixture = JSON.parse(readFileSync("evals/mail-files.json", "utf8"));
const parts = fixture.parts as { name: string; body: string }[];
function packet(extra = "") {
  return [
    "--parcel",
    "Content-Type: text/plain",
    "",
    "Attached",
    ...parts.flatMap(({ name, body }) => [
      "--parcel",
      "Content-Type: text/plain",
      'Content-Disposition: attachment; filename="' + name + '"',
      "Content-Transfer-Encoding: base64",
      "",
      Buffer.from(body + extra).toString("base64"),
    ]),
    "--parcel--",
    "",
  ].join("\r\n");
}
test("inbound MIME binds clean parts once and withholds the whole envelope during outage", async (t) => {
  const s = await staged(t);
  const { db, login, call, store } = s;
  const { configure } = files(s);
  const admin = await login("admin"),
    staff = await login("agent");
  await configure(admin);
  const send = async (extra = "", id?: string) => {
    const mail = await inbound(s, mailbox, {
      id,
      headers: ['Content-Type: multipart/mixed; boundary="parcel"'],
      text: packet(extra),
    });
    await mail.emit();
    const fetched = await fetchNext(db, localReader(db), 3000, store);
    return { mail, fetched };
  };
  const { mail, fetched } = await send();
  assert.equal(fetched?.state, "ready", JSON.stringify(fetched));
  const first = await threadNext(db);
  assert.ok(first?.ticketId);
  const view = await call("GET", "/v1/agent/tickets/" + first.ticketId, staff);
  const docs = view.json().messages[0].documents;
  assert.equal(docs.length, 2);
  for (const part of parts) {
    const file = docs.find((d: { name: string }) => d.name === part.name);
    const grant = (
      await call("POST", "/v1/documents/" + file.id + "/grant", staff, {})
    ).json();
    assert.equal(
      (await call("GET", "/v1/documents/" + grant.grant_id, staff)).body,
      part.body,
    );
  }
  await mail.emit();
  assert.equal(await fetchNext(db, localReader(db), 3000, store), null);
  await send("", mail.internetId);
  assert.equal((await threadNext(db))?.reason, "duplicate");
  await send("different", mail.internetId);
  assert.equal((await threadNext(db))?.reason, "id_conflict");
  assert.equal((await send(fixture.withheld)).fetched?.reason, "file_rejected");
  await send();
  await configure(admin, "outage");
  assert.equal((await threadNext(db))?.reason, "file_unavailable");
  assert.equal((await send()).fetched?.reason, "file_unavailable");
  assert.equal(
    (
      await db.query(
        "SELECT id FROM private_objects WHERE message_id IS NOT NULL",
      )
    ).rowCount,
    2,
  );
  assert.equal((await db.query("SELECT id FROM tickets")).rowCount, 1);
});
test("outgoing files require review, fit encoded limits and never include private or quarantined bytes", async (t) => {
  const s = await staged(t);
  const { db, login, call, store } = s;
  const { configure, upload } = files(s);
  const agent = await login("agent"),
    admin = await login("admin"),
    other = await login("agent", "south");
  await configure(admin);
  const path = "/v1/agent/tickets/" + (await emailTicket(db));
  const body = "Here are your documents";
  const write = (
    route: string,
    data: Record<string, unknown>,
    actor = agent,
    version = 2,
    key: string = randomUUID(),
  ) =>
    call(
      "POST",
      path + "/" + route,
      actor,
      { body, ...data },
      { "if-match": '"' + version + '"', "idempotency-key": key },
    );
  const add = async (name: string, text: string) =>
    (await upload(agent, name, Buffer.from(text))).id;
  const note = await add("secret.txt", "STAFF");
  assert.equal(
    (await write("notes", { documents: [note] }, agent, 1)).statusCode,
    201,
  );
  const blocked = await add("blocked.txt", fixture.withheld);
  for (const id of [note, blocked])
    assert.equal(
      (await write("audience", { cc: [], documents: [id] })).statusCode,
      422,
    );
  const large = await Promise.all(
    ["a", "b"].map((n) => add(n + ".txt", "x".repeat(800000))),
  );
  assert.equal(
    (await write("audience", { cc: [], documents: large })).statusCode,
    422,
  );
  const documents = await Promise.all(parts.map((p) => add(p.name, p.body)));
  const input = { cc: ["copy@north.example"], documents };
  assert.equal((await write("audience", input, other)).statusCode, 404);
  assert.equal((await write("replies", { documents })).statusCode, 422);
  const preview = await write("audience", input);
  assert.equal(preview.statusCode, 200, preview.body);
  const { approval, files: reviewed } = preview.json();
  assert.equal(reviewed.length, 2);
  assert.equal(
    (await write("replies", { approval: { ...approval, cc: [] } })).statusCode,
    409,
  );
  assert.equal(
    (
      await write("replies", {
        approval: { ...approval, documents: documents.slice(1) },
      })
    ).statusCode,
    409,
  );
  await configure(admin, "outage");
  assert.equal((await write("replies", { approval })).statusCode, 422);
  await configure(admin);
  const send = () => write("replies", { approval }, agent, 2, "approved");
  const reply = await send();
  assert.equal(reply.statusCode, 201, reply.body);
  assert.deepEqual((await send()).json(), reply.json());
  const provider = localSender(db);
  assert.equal(
    (
      await dispatch(
        db,
        {
          async send(key, payload) {
            await provider.send(key, payload);
            throw Error("lost");
          },
        },
        store,
      )
    )?.state,
    "uncertain",
  );
  await due(db);
  assert.equal((await dispatch(db, provider, store))?.state, "accepted");
  assert.equal((await dispatch(db, provider, store))?.state, "accepted");
  const { rows } = await db.query("SELECT raw FROM simulated_deliveries");
  assert.equal(rows.length, 2);
  for (const { raw } of rows) {
    assert.ok(Buffer.byteLength(raw) < fixture.maxEnvelope);
    const parsed = await parseMail(raw);
    assert.equal(parsed.text?.trim(), body);
    assert.equal(parsed.attachments.length, 2);
    for (const part of parts) {
      const match = parsed.attachments.find((a) => a.filename === part.name);
      assert.ok(match);
      assert.equal(
        Buffer.from(match.content as ArrayBuffer).toString(),
        part.body,
      );
    }
  }
  const final = await add("later.txt", "Requires review");
  const next = await write(
    "audience",
    { cc: [], documents: [final] },
    agent,
    3,
  );
  assert.equal(
    (await write("replies", { approval: next.json().approval }, agent, 3))
      .statusCode,
    201,
  );
  let revoked = false;
  assert.equal(
    (
      await dispatch(db, provider, {
        ...store,
        async read(info) {
          const data = await store.read(info);
          await db.query("UPDATE members SET active=false WHERE role='agent'");
          revoked = true;
          return data;
        },
      })
    )?.state,
    "suppressed",
  );
  assert.equal(revoked, true);
  assert.equal(
    (await db.query("SELECT raw FROM simulated_deliveries")).rowCount,
    2,
  );
});
