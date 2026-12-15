import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { staged } from "./session.ts";
import { files } from "./documents.ts";
export async function surveyDesk(s: Awaited<ReturnType<typeof staged>>) {
  const { post } = files(s);
  const admin = await s.login("admin"),
    owner = await s.login(),
    staff = await s.login("agent");
  const { id } = (
    await post("/v1/me/tickets", owner, {
      subject: "Portal survey",
      body: "Help",
    })
  ).json();
  const path = "/v1/agent/tickets/" + id,
    portal = "/v1/me/tickets/" + id;
  const settings = (
    enabled = true,
    revision = 0,
    cookie = admin,
    key: string = randomUUID(),
  ) => post("/v1/admin/surveys", cookie, { enabled, revision, days: 2 }, key);
  const change = async (
    status: string,
    version: number,
    key: string = randomUUID(),
  ) => {
    const result = await s.call(
      "PATCH",
      path,
      admin,
      { status },
      { "idempotency-key": key, "if-match": '"' + version + '"' },
    );
    assert.equal(result.statusCode, 200, result.body);
    return result.json().version;
  };
  const invite = async () =>
    (await s.call("GET", portal + "/survey", owner)).json().invitation;
  const rate = (
    token: string,
    score = 4,
    comment = "Useful reply",
    cookie = owner,
    key: string = randomUUID(),
  ) => post("/v1/me/surveys/" + token, cookie, { score, comment }, key);
  return {
    id,
    admin,
    owner,
    staff,
    settings,
    change,
    portal,
    path,
    invite,
    rate,
  };
}
