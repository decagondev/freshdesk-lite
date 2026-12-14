import assert from "node:assert/strict";
import type { staged } from "./session.ts";
import { files } from "./documents.ts";
import type { Policy } from "../../app/deadlines/targets.ts";
export const weekdays = {
  zone: "Europe/London",
  shifts: [1, 2, 3, 4, 5].map((day) => ({ day, start: "09:00", end: "17:00" })),
  holidays: [] as string[],
};
export const defaults = { first: 120, next: 60, resolution: 480 };
export const basePolicy: Policy = {
  enabled: true,
  revision: 0,
  defaults,
  overrides: [],
};
export async function enable(
  s: Awaited<ReturnType<typeof staged>>,
  admin: string,
  definition = weekdays,
  policy = basePolicy,
) {
  const { post } = files(s);
  const create = await post("/v1/admin/calendar", admin, {
    definition,
    revision: 0,
    enabled: true,
  });
  assert.equal(create.statusCode, 200, create.body);
  const save = await post("/v1/admin/targets", admin, {
    calendar_revision: 1,
    policy,
  });
  assert.equal(save.statusCode, 200, save.body);
}
