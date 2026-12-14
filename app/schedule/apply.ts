import { alertLead } from "../deadlines/warnings.ts";
import { randomUUID } from "node:crypto";
import type { Actor } from "../identity.ts";
import { audit } from "../audit.ts";
import { Problem } from "../http.ts";
import { setProperties } from "../lifecycle.ts";
import type { Effect } from "./queue.ts";
import { current } from "./waiting.ts";
export const executeWaiting: Effect = async (c, job, ticket, at) => {
  if (job.kind === "warning" || job.kind === "escalation")
    return alertLead(c, job, ticket, at);
  const w = job.workspace_id;
  const kind = job.kind;
  if (kind !== "remind" && kind !== "close")
    throw Error("Unrecognised scheduled action");
  const p = await current(c, w, kind);
  if (
    !p.enabled ||
    p.revision !== job.revision ||
    ticket.status !== (kind === "remind" ? "pending" : "resolved")
  )
    return "cancelled";
  if (
    (
      await c.query(
        "SELECT 1 FROM messages WHERE workspace_id=$1 AND ticket_id=$2 AND author_id=$3 AND seq>=$4",
        [w, ticket.id, ticket.requester_id, job.expected_version],
      )
    ).rowCount
  )
    return "cancelled";
  const {
    rows: [user],
  } = await c.query<Actor>(
    "SELECT m.*,w.slug AS workspace FROM members m JOIN workspaces w ON m.workspace_id=w.id WHERE m.workspace_id=$1 AND m.id=$2 AND m.role='admin' AND m.active FOR SHARE OF m",
    [w, p.actor_id],
  );
  if (!user) return "cancelled";
  const trace = randomUUID();
  if (kind === "close") {
    try {
      await setProperties({ c, user, trace }, ticket, { status: "closed" });
    } catch (e) {
      if (e instanceof Problem && e.statusCode === 422) return "cancelled";
      throw e;
    }
  }
  await audit(
    c,
    trace,
    w,
    null,
    kind === "close" ? "action.auto_closed" : "action.reminded",
    ticket.id,
  );
  return "applied";
};
