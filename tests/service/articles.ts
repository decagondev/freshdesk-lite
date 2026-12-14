import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { staged } from "./session.ts";
type Stage = Awaited<ReturnType<typeof staged>>;
export const corpus = JSON.parse(readFileSync("evals/search.json", "utf8")) as [
  string | null,
  string,
  ...string[],
][];
export async function publish(
  stage: Stage,
  admin: string,
  title: string,
  body: string,
  category = "Billing",
) {
  const draft = await stage.call(
    "POST",
    "/v1/agent/articles",
    admin,
    { category, folder: "Getting started", title, body },
    { "idempotency-key": randomUUID() },
  );
  const { id, version } = draft.json();
  const result = await stage.call(
    "POST",
    "/v1/admin/articles",
    admin,
    { id, version, action: "publish" },
    { "idempotency-key": randomUUID() },
  );
  if (result.statusCode !== 200) throw Error("Publication failed");
  return result.json();
}
