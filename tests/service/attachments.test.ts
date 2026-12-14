import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { extract } from "../../app/mail/inbound.ts";
import { mailbox } from "../../app/mail/provider.ts";
import { threadNext } from "../../app/mail/threading.ts";
const upload = {
  mime: "image/png",
  base64: readFileSync("site/screens/request.png").toString("base64"),
};
test("opt-in attachment grants respect ticket, note and active account scope and expiry", async (t) => {
  const { login, db, call } = await staged(t);
  const owner = await login(),
    agent = await login("agent"),
    south = await login("agent", "south");
  const url = "/v1/me/tickets";
  const create = () =>
    call(
      "POST",
      url,
      owner,
      { body: "Here", subject: "Screen", attachment: upload },
      { "idempotency-key": "sample" },
    );
  assert.equal((await create()).statusCode, 409);
  await db.query(
    "UPDATE workspaces SET screenshot_mode='simulated' WHERE slug='north'",
  );
  await db.query(
    "INSERT INTO members(workspace_id,email,role,name) SELECT id,'sam@north.example','requester','Sam' FROM workspaces WHERE slug='north'",
  );
  const other = await login("requester", "north", "sam@north.example");
  const { id } = (await create()).json();
  const first = (await call("GET", url + "/" + id, owner)).json().messages[0];
  assert.equal(first.attachment, "available");
  const grant = (message: string, who: string) =>
    call("POST", "/v1/screenshots/" + message + "/grant", who);
  const path =
    "/v1/screenshots/" + (await grant(first.id, owner)).json().grant_id;
  assert.equal(
    (await call("GET", path, owner)).headers["content-type"],
    "image/png",
  );
  for (const user of [south, other]) {
    assert.equal((await grant(first.id, user)).statusCode, 404);
    assert.equal((await call("GET", path, user)).statusCode, 404);
  }
  await db.query(
    "UPDATE screenshot_grants SET expires_at=now()-interval '1 second'",
  );
  assert.equal((await call("GET", path, owner)).statusCode, 404);
  const note = await call(
    "POST",
    "/v1/agent/tickets/" + id + "/notes",
    agent,
    { body: "Internal", attachment: upload },
    { "if-match": '"1"', "idempotency-key": "internal" },
  );
  const privateId = note.json().message_id;
  assert.equal((await grant(privateId, owner)).statusCode, 404);
  const staffPath =
    "/v1/screenshots/" + (await grant(privateId, agent)).json().grant_id;
  assert.equal((await call("GET", staffPath, agent)).statusCode, 200);
  assert.equal((await call("GET", staffPath, owner)).statusCode, 404);
  assert.equal(
    (await call("GET", url + "/" + id, owner)).json().messages.length,
    1,
  );
  await db.query("UPDATE workspaces SET screenshot_mode='off'");
  assert.equal((await call("GET", staffPath, agent)).statusCode, 404);
});
test("failed screening stores only visible placeholders", async (t) => {
  const { db, call, login } = await staged(t);
  const owner = await login();
  const url = "/v1/me/tickets";
  for (const [expected, attachment] of Object.entries({
    oversized: { ...upload, base64: Buffer.alloc(524289).toString("base64") },
    rejected: { ...upload, base64: "YQ==" },
    unsupported: { ...upload, mime: "text/plain" },
    unavailable: upload,
  })) {
    await db.query("UPDATE workspaces SET screenshot_mode=$1", [
      expected === "unavailable" ? "outage" : "simulated",
    ]);
    const r = await call(
      "POST",
      url,
      owner,
      { body: "Text", subject: "Question", attachment },
      { "idempotency-key": randomUUID() },
    );
    const msg = (await call("GET", url + "/" + r.json().id, owner)).json()
      .messages[0];
    assert.equal(msg.attachment, expected);
  }
  assert.equal((await db.query("SELECT * FROM screenshots")).rowCount, 0);
});
test("a MIME screenshot is screened before joining the email timeline", async (t) => {
  const { db } = await staged(t);
  const verifiedAddress = "maya@north.example";
  const raw = [
    "From: " + verifiedAddress,
    "Message-ID: <test@north.example>",
    'Content-Type: multipart/mixed; boundary="parts"',
    "",
    "--parts",
    "Content-Type: text/plain",
    "",
    "Screen",
    "--parts",
    "Content-Type: image/png",
    'Content-Disposition: attachment; filename="test.png"',
    "Content-Transfer-Encoding: base64",
    "",
    upload.base64,
    "--parts--",
    "",
  ].join("\r\n");
  const msg = {
    providerId: "test",
    recipient: mailbox,
    raw,
    evidence: { verifiedAddress, aligned: true, forwarded: false },
  };
  assert.equal((await extract(msg)).reason, "unsupported_content");
  const { content } = await extract(msg, "simulated");
  assert.equal(content?.attachment?.status, "available");
  await db.query("UPDATE workspaces SET screenshot_mode='simulated'");
  await db.query(
    `INSERT INTO inbound_mail(workspace_id,account,provider_id,mailbox,state,content) SELECT id,'local','test',$1,'ready',$2 FROM workspaces WHERE slug='north'`,
    [mailbox, content],
  );
  assert.equal((await threadNext(db))?.state, "processed");
  assert.equal((await db.query("SELECT * FROM screenshots")).rowCount, 1);
});
