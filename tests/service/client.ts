import { randomUUID } from "node:crypto";
import { strict as assert } from "node:assert";
import type { staged } from "./session.ts";
export function integration(s: Awaited<ReturnType<typeof staged>>) {
  const path = "/v1/admin/clients";
  const manage = (
    admin: string,
    data: Record<string, unknown>,
    key: string = randomUUID(),
  ) => s.call("POST", path, admin, data, { "idempotency-key": key });
  const issue = async (
    admin: string,
    scopes: string[],
    group_id: string | null = null,
  ) => {
    const result = await manage(admin, {
      action: "issue",
      label: "Local connector",
      days: 2,
      scopes,
      group_id,
    });
    assert.equal(result.statusCode, 200);
    return result.json() as { id: string; version: number; credential: string };
  };
  const request = (
    key: string,
    path: string,
    workspace = "north",
    payload?: Record<string, unknown>,
    headers: Record<string, string> = {},
  ) =>
    s.call(
      payload ? "POST" : "GET",
      "/v1/service/" + workspace + "/" + path,
      "",
      payload,
      { ...headers, authorization: "Bearer " + key },
    );
  return { manage, issue, request, path };
}
