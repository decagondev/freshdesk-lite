import { randomUUID } from "node:crypto";
import { digest, maxBytes } from "../../app/files/storage.ts";
import type { staged } from "./session.ts";
import assert from "node:assert/strict";
type Session = Awaited<ReturnType<typeof staged>>;
export function files(s: Session) {
  const admin = "/v1/admin/documents";
  const post = (
    url: string,
    cookie: string,
    body: Record<string, unknown>,
    key: string = randomUUID(),
  ) => s.call("POST", url, cookie, body, { "idempotency-key": key });
  const policy = async (cookie: string) =>
    (await s.call("GET", admin, cookie)).json();
  async function configure(
    cookie: string,
    mode = "simulated",
    limit = maxBytes,
    types = ["text/plain", "image/png", "image/jpeg"],
  ) {
    const { version } = (await policy(cookie)).policy;
    const result = await post(admin, cookie, { mode, types, limit, version });
    assert.equal(result.statusCode, 200, result.body);
  }
  async function upload(
    cookie: string,
    name: string,
    bytes: Buffer,
    mime = "text/plain",
  ) {
    const data = { name, mime, bytes: bytes.length, digest: digest(bytes) };
    const key = randomUUID();
    const reserve = () => post("/v1/documents", cookie, data, key);
    const first = await reserve();
    assert.equal(first.statusCode, 200, first.body);
    assert.deepEqual((await reserve()).json(), first.json());
    const id = first.json().id;
    const complete = (actor = cookie, k: string = randomUUID()) =>
      post(
        "/v1/documents/" + id + "/complete",
        actor,
        { base64: bytes.toString("base64") },
        k,
      );
    const result = await complete(cookie, key);
    assert.equal(result.statusCode, 200, result.body);
    assert.deepEqual((await complete(cookie, key)).json(), result.json());
    return { id, complete, screening: result.json().screening };
  }
  return { post, configure, policy, upload };
}
