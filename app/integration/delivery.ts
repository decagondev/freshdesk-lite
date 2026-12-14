import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";
import { z } from "zod";
import { tx } from "../database.ts";
import { audit } from "../audit.ts";
import { approved, mac } from "../connectors/events.ts";
import { feedPage } from "./reads.ts";

export const kinds = z.enum([
  "tickets",
  "groups",
  "fields",
  "articles",
  "contacts",
  "companies",
  "users",
]);
export const eligibleClient = `i.revoked_at IS NULL AND i.expires_at>clock_timestamp() AND 'read'=ANY(i.scopes)
 AND (i.group_id IS NULL OR EXISTS(SELECT 1 FROM support_groups g WHERE g.workspace_id=i.workspace_id AND g.id=i.group_id AND g.active))`;
export function prepareReferences(db: Pool) {
  return tx(db, async (c) => {
    const {
      rows: [s],
    } = await c.query(`SELECT s.*,i.group_id FROM change_subscriptions s
 JOIN integration_clients i ON (i.workspace_id,i.id)=(s.workspace_id,s.client_id)
 WHERE s.state='active' AND ${eligibleClient} AND EXISTS(SELECT 1 FROM service_changes e
 WHERE e.workspace_id=s.workspace_id AND (e.position IS NULL OR e.position>s.checkpoint))
 ORDER BY s.checkpoint,s.id LIMIT 1 FOR SHARE OF i SKIP LOCKED FOR UPDATE OF s SKIP LOCKED`);
    if (!s) return false;
    const w = s.workspace_id;
    const { items, after } = await feedPage(
      c,
      w,
      s.group_id,
      s.checkpoint,
      50,
      s.kind,
    );
    if (items.length) {
      await c.query(
        `INSERT INTO change_deliveries(workspace_id,subscription_id,change_id,position,action)
 SELECT $1,$2,change_id,cursor,action FROM jsonb_to_recordset($3::jsonb) AS r(change_id bigint,cursor bigint,action text)
 ON CONFLICT DO NOTHING`,
        [w, s.id, JSON.stringify(items)],
      );
    }
    // The feed assignment lock holds the high-water mark stable even with no matching rows.
    await c.query(
      `UPDATE change_subscriptions SET checkpoint=coalesce($3::bigint,
 (SELECT max(position) FROM service_changes WHERE workspace_id=$1),checkpoint) WHERE workspace_id=$1 AND id=$2`,
      [w, s.id, items.length ? after : null],
    );
    return true;
  });
}

const route = z.object({
  workspace_id: z.uuid(),
  subscription_id: z.uuid(),
  destination: approved,
  key_version: z.number().int().positive(),
});
const reference = z.strictObject({
  type: z.literal("desk.change.v1"),
  event_id: z.uuid(),
  change_id: z.string().regex(/^[1-9]\d*$/),
  cursor: z.string().regex(/^[1-9]\d*$/),
  kind: kinds,
  id: z.uuid(),
  action: z.enum(["refresh", "remove"]),
  recorded_at: z.iso.datetime(),
});
export type Route = z.infer<typeof route>;
type Reference = z.infer<typeof reference>;
type Packet = { body: string; signature: string; key_version: number };
const seed = randomBytes(32);
function key(r: Route) {
  const { workspace_id, subscription_id, destination, key_version } =
    route.parse(r);
  return mac(
    seed,
    JSON.stringify([workspace_id, subscription_id, destination, key_version]),
  );
}
export function seal(r: Route, item: Reference): Packet {
  const body = JSON.stringify(reference.parse(item));
  return {
    body,
    key_version: r.key_version,
    signature: mac(key(r), body).toString("hex"),
  };
}
export async function receive(db: Pool, r: Route, packet: Packet) {
  if (
    r.key_version !== packet.key_version ||
    !/^[a-f0-9]{64}$/.test(packet.signature) ||
    !timingSafeEqual(
      mac(key(r), packet.body),
      Buffer.from(packet.signature, "hex"),
    )
  )
    return "rejected";
  let item: Reference;
  try {
    item = reference.parse(JSON.parse(packet.body));
  } catch {
    return "rejected";
  }
  const args = [
    r.workspace_id,
    r.subscription_id,
    item.event_id,
    item,
    r.key_version,
  ];
  const result = await db.query(
    `INSERT INTO local_change_receipts(workspace_id,subscription_id,event_id,payload,key_version)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
    args,
  );
  if (result.rowCount) return "accepted";
  const same = await db.query(
    "SELECT 1 FROM local_change_receipts WHERE workspace_id=$1 AND subscription_id=$2 AND event_id=$3 AND payload=$4::jsonb",
    args.slice(0, 4),
  );
  return same.rowCount ? "duplicate" : "rejected";
}
// Only the in-process simulator is invoked here. Shared grant locks fence pause, removal and rotation.
export function deliverReference(
  db: Pool,
  simulation: "available" | "offline" | "lost" = "available",
) {
  return tx(db, async (c) => {
    const {
      rows: [j],
    } =
      await c.query(`SELECT j.*,i.group_id,s.key_version,s.destination,e.kind,e.recorded_at,e.resource_id
 FROM change_deliveries j JOIN change_subscriptions s ON (j.workspace_id,j.subscription_id)=(s.workspace_id,s.id)
 JOIN integration_clients i ON (i.workspace_id,i.id)=(s.workspace_id,s.client_id)
 JOIN service_changes e ON e.event_id=j.change_id AND e.workspace_id=j.workspace_id AND e.kind=s.kind
 WHERE s.state='active' AND j.state='queued' AND j.due<=clock_timestamp() AND ${eligibleClient}
 AND (i.group_id IS NULL OR e.kind IN ('fields','articles') OR e.current_group=i.group_id OR e.previous_group=i.group_id)
 ORDER BY j.due,j.position LIMIT 1 FOR SHARE OF i,s SKIP LOCKED FOR UPDATE OF j SKIP LOCKED`);
    if (!j) return null;
    if (
      j.group_id &&
      !(
        await c.query(
          "SELECT 1 FROM support_groups WHERE workspace_id=$1 AND id=$2 AND active FOR SHARE",
          [j.workspace_id, j.group_id],
        )
      ).rowCount
    )
      return null;
    const r = route.parse(j);
    const packet = seal(r, {
      type: "desk.change.v1",
      event_id: j.event_id,
      change_id: j.change_id,
      cursor: j.position,
      kind: j.kind,
      id: j.resource_id,
      action: j.action,
      recorded_at: j.recorded_at.toISOString(),
    });
    const result =
      simulation === "offline" ? "timeout" : await receive(db, r, packet);
    const outcome = simulation === "lost" ? "timeout" : result;
    const state =
      outcome === "accepted" || outcome === "duplicate"
        ? "delivered"
        : outcome === "rejected" || j.attempts >= 2
          ? "review"
          : "queued";
    await c.query(
      `UPDATE change_deliveries SET outcome=$3,state=$4,attempts=attempts+1,
 due=now()+30*(attempts+1)*interval '1 second' WHERE workspace_id=$1 AND event_id=$2`,
      [j.workspace_id, j.event_id, outcome, state],
    );
    await audit(
      c,
      randomUUID(),
      j.workspace_id,
      null,
      "subscription." + state,
      j.event_id,
    );
    return state;
  });
}
