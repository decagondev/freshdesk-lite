import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { staged } from "./session.ts";
import { files } from "./documents.ts";
import { enable, weekdays, basePolicy } from "./targets.ts";
import { tx } from "../../app/database.ts";
import { syncResponses } from "../../app/deadlines/responses.ts";
import { syncResolution } from "../../app/deadlines/resolution.ts";
export const examples = JSON.parse(
  readFileSync("evals/service-outcomes.json", "utf8"),
);
export async function outcomeDesk(s: Awaited<ReturnType<typeof staged>>) {
  const { db, call, login } = s,
    { post } = files(s);
  const admin = await login("admin"),
    owner = await login();
  const w = (await call("GET", "/v1/me", admin)).json().workspace_id;
  await enable(s, admin, weekdays, { ...basePolicy, pauses: ["pending"] });
  assert.equal(
    (await post("/v1/admin/reporting", admin, { enabled: true })).statusCode,
    200,
  );
  assert.equal(
    (
      await post("/v1/admin/surveys", admin, {
        enabled: true,
        days: 7,
        revision: 0,
      })
    ).statusCode,
    200,
  );
  const at = (minutes: number) =>
    new Date(Date.parse(examples.start) + minutes * 60000);
  for (const item of examples.tickets) {
    const { id } = (
      await post("/v1/me/tickets", owner, { subject: "Desk", body: "Question" })
    ).json();
    const path = "/v1/agent/tickets/" + id;
    let version = 1;
    const headers = () => ({
      "if-match": '"' + version + '"',
      "idempotency-key": randomUUID(),
    });
    const transition = async (status: string, minutes: number) => {
      const res = await call("PATCH", path, admin, { status }, headers());
      assert.equal(res.statusCode, 200, res.body);
      version = res.json().version;
      await db.query(
        "UPDATE ticket_changes SET recorded_at=$3 WHERE ticket_id=$1 AND version=$2",
        [id, version, at(minutes)],
      );
    };
    // Replace only this fixture's timestamps and replay the same event history.
    await db.query("UPDATE tickets SET created_at=$2 WHERE id=$1", [id, at(0)]);
    await db.query("UPDATE messages SET created_at=$2 WHERE ticket_id=$1", [
      id,
      at(0),
    ]);
    if (item.reply) {
      const reply = await call(
        "POST",
        path + "/replies",
        admin,
        { body: "Public response" },
        headers(),
      );
      assert.equal(reply.statusCode, 201, reply.body);
      version = reply.json().version;
      await db.query(
        "UPDATE messages SET created_at=$2 WHERE ticket_id=$1 AND seq=$3",
        [id, at(item.reply), version],
      );
    }
    if (item.pending) await transition("pending", item.pending);
    if (item.resume) await transition("open", item.resume);
    if (item.resolved) await transition("resolved", item.resolved);
    if (item.score) {
      const { invitation } = (
        await call("GET", "/v1/me/tickets/" + id + "/survey", owner)
      ).json();
      assert.equal(
        (
          await post("/v1/me/surveys/" + invitation.id, owner, {
            score: item.score,
            comment: "Private observation",
          })
        ).statusCode,
        200,
      );
    }
    await tx(db, async (c) => {
      await c.query(
        "DELETE FROM service_intervals WHERE workspace_id=$1 AND ticket_id=$2",
        [w, id],
      );
      await syncResponses(c, w, id);
      await syncResolution(c, w, id);
    });
    if (item.reopened) await transition("open", item.reopened);
  }
  const filters = new URLSearchParams({
    from: examples.date,
    to: examples.date,
    zone: "UTC",
  }).toString();
  const get = (who = admin, extra = "") =>
    call("GET", "/v1/agent/reports?" + filters + extra, who);
  const stop = () =>
    post("/v1/admin/targets/stop", admin, { policy: 1, alerts: 0 });
  return { admin, filters, get, stop };
}
