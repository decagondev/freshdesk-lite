import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { tx } from "../database.ts";
import { audit } from "../audit.ts";
import {
  destinations,
  localProvider,
  type Job,
  type Outcome,
  type Provider,
} from "./events.ts";

import { slack } from "./slack.ts";
async function deliver(
  send: Provider,
  job: Job,
  timeout: number,
): Promise<Outcome> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      send(job, abort.signal),
      new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => {
          resolve("timeout");
          abort.abort();
        }, timeout);
      }),
    ]);
  } catch {
    return "timeout";
  } finally {
    clearTimeout(timer);
  }
}
export async function dispatch(
  db: Pool,
  send: Provider = localProvider(db),
  timeout = 3000,
) {
  const job = await tx(db, async (c) => {
    const {
      rows: [j],
    } = await c.query<
      Job & { state: string }
    >(`SELECT j.* FROM connector_jobs j JOIN connector_destinations d USING(workspace_id,destination)
 WHERE d.state='active' AND j.state IN ('queued','leased') AND j.due<=now()
 ORDER BY j.due,j.event_id LIMIT 1 FOR UPDATE OF j SKIP LOCKED`);
    if (!j) return null;
    if (j.attempts >= 3 || (j.state === "leased" && j.destination === slack)) {
      await c.query(
        "UPDATE connector_jobs SET state='review',outcome='expired',lease=NULL WHERE workspace_id=$1 AND event_id=$2",
        [j.workspace_id, j.event_id],
      );
      await audit(
        c,
        randomUUID(),
        j.workspace_id,
        null,
        "connector.review",
        j.event_id,
      );
      return "review" as const;
    }
    const {
      rows: [leased],
    } = await c.query<Job>(
      `UPDATE connector_jobs SET state='leased',lease=gen_random_uuid(),attempts=attempts+1,due=now()+interval '1 minute'
 WHERE workspace_id=$1 AND event_id=$2 RETURNING *`,
      [j.workspace_id, j.event_id],
    );
    return leased;
  });
  if (!job || job === "review") return job;
  const { workspace_id: w, event_id: id, lease } = job;
  const args = [w, id, lease];
  const { rowCount } = await db.query(
    `SELECT 1 FROM connector_jobs j JOIN connector_destinations d USING(workspace_id,destination)
 WHERE workspace_id=$1 AND event_id=$2 AND lease=$3 AND d.state='active'`,
    args,
  );
  if (!rowCount) return "stopped";
  const outcome = destinations.safeParse(job.destination).success
    ? await deliver(send, job, timeout)
    : "rejected";
  const state =
    outcome === "accepted" || outcome === "duplicate"
      ? "delivered"
      : outcome === "rejected" || job.attempts >= 3 || job.destination === slack
        ? "review"
        : "queued";
  return tx(db, async (c) => {
    const updated = await c.query(
      `UPDATE connector_jobs SET state=$4,outcome=$5,lease=NULL,due=now()+$6::int*interval '1 second'
 WHERE workspace_id=$1 AND event_id=$2 AND lease=$3`,
      [...args, state, outcome, job.attempts * 30],
    );
    if (!updated.rowCount) return "stopped";
    await audit(c, randomUUID(), w, null, "connector." + state, id);
    return state;
  });
}
