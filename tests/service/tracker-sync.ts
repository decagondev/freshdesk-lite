import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { trackerDesk } from "./tracker.ts";
import { dispatchTracker } from "../../app/connectors/tracker.ts";
import type { staged } from "./session.ts";
import { files } from "./documents.ts";
export async function syncDesk(s: Awaited<ReturnType<typeof staged>>) {
  const desk = await trackerDesk(s);
  const { post } = files(s);
  await desk.install();
  await desk.confirm((await desk.preview()).json().id);
  assert.equal(await dispatchTracker(s.db), "linked");
  const key = (await desk.view()).tracker.key;
  const receive = (payload: Record<string, unknown>, cookie = desk.admin) =>
    post("/v1/admin/tracker-events", cookie, {
      id: randomUUID(),
      origin: "tracker",
      key,
      ...payload,
    });
  const act = (
    payload: Record<string, unknown>,
    cookie = desk.agent,
    request: string = randomUUID(),
  ) =>
    post(
      desk.ticketPath + "/tracker-sync",
      cookie,
      { version: 1, ...payload },
      request,
    );
  assert.equal(
    (await act({ action: "toggle", enabled: true })).statusCode,
    200,
  );
  return { ...desk, receive, act, key };
}
