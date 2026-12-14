import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { staged } from "./session.ts";
import { files } from "./documents.ts";
import { digest, maxBytes } from "../../app/files/storage.ts";
const cases = JSON.parse(readFileSync("evals/document-screening.json", "utf8"));
test("configured formats require matching bytes, size and a successful simulation in this workspace", async (t) => {
  const s = await staged(t);
  const { login, db } = s;
  const admin = await login("admin"),
    owner = await login(),
    other = await login("admin", "south"),
    staff = await login("agent");
  const { post, configure, policy, upload } = files(s);
  const path = "/v1/admin/documents";
  const original = (await policy(admin)).policy;
  assert.equal(original.mode, "off");
  const reservation = {
    name: "check.txt",
    mime: "text/plain",
    bytes: 1,
    digest: digest(Buffer.from("X")),
  };
  assert.equal(
    (await post("/v1/documents", owner, reservation)).statusCode,
    409,
  );
  assert.equal((await post(path, staff, original)).statusCode, 403);
  await configure(admin, "simulated", 32);
  await configure(other);
  assert.equal((await post(path, admin, original)).statusCode, 409);
  assert.equal(
    (
      await post("/v1/documents", owner, {
        ...reservation,
        bytes: maxBytes + 1,
      })
    ).statusCode,
    400,
  );
  for (const row of cases) {
    if (row.result === "unavailable") await configure(admin, "outage");
    const doc = await upload(owner, row.name, Buffer.from(row.body), row.mime);
    assert.equal(doc.screening, row.result, row.name);
    assert.equal((await doc.complete(other)).statusCode, 404);
    assert.equal((await doc.complete(staff)).statusCode, 404);
    if (row.result === "unavailable") {
      await configure(admin);
      assert.equal((await doc.complete()).json().screening, "clean");
    }
  }
  for (const format of ["png", "jpeg"] as const) {
    const bytes = await sharp({
      create: { width: 2, height: 2, channels: 3, background: "red" },
    })
      .toFormat(format)
      .toBuffer();
    assert.equal(
      (await upload(owner, "photo." + format, bytes, "image/" + format))
        .screening,
      "clean",
    );
    assert.equal(
      (await upload(owner, "label.txt", bytes)).screening,
      "mismatch",
    );
  }
  await configure(admin, "simulated", maxBytes, ["image/png"]);
  assert.equal(
    (await upload(owner, "memo.txt", Buffer.from("Plain"))).screening,
    "unsupported",
  );
  assert.deepEqual((await policy(other)).held, []);
  const review = await policy(admin);
  assert.equal(
    review.held.find((row: { reason: string }) => row.reason === "unsupported")
      .count,
    2,
  );
  assert.doesNotMatch(JSON.stringify(review), /memo|SIMULATED-REJECT/);
  const row = await db.query(
    "SELECT 1 FROM private_objects WHERE screening='clean'",
  );
  assert.equal(row.rowCount, 4);
  assert.equal(
    (await db.query("SELECT 1 FROM audit_events WHERE event='files.clean'"))
      .rowCount,
    4,
  );
});
