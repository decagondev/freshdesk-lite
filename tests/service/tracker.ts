import { randomUUID } from "node:crypto";
import type { staged } from "./session.ts";
import { pairDesk } from "./case-pair.ts";
import { files } from "./documents.ts";
export async function trackerDesk(s: Awaited<ReturnType<typeof staged>>) {
  const desk = await pairDesk(s);
  const { post } = files(s);
  const path = desk.path(desk.first.id);
  const install = (enabled = true, destination = "jira", cookie = desk.admin) =>
    post("/v1/admin/connectors", cookie, {
      enabled,
      action: destination,
      destination,
    });
  const send = (
    body: Record<string, unknown>,
    cookie = desk.agent,
    key: string = randomUUID(),
  ) => post(path + "/tracker", cookie, body, key);
  const preview = (key: string | null = null) =>
    send({ action: "preview", key, summary: "Edited engineering summary" });
  const confirm = (
    review: string,
    cookie = desk.agent,
    key: string = randomUUID(),
  ) => send({ action: "confirm", review }, cookie, key);
  const view = async () => (await s.call("GET", path, desk.agent)).json();
  return { ...desk, ticketPath: path, install, send, preview, confirm, view };
}
