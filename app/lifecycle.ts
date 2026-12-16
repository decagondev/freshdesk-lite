import { surveyTransition } from "./surveys.ts";
import { resolutionChange } from "./deadlines/resolution.ts";
import { planWaiting } from "./schedule/waiting.ts";
import { enqueueSlack } from "./connectors/slack.ts";
import { checkCompletion } from "./completion.ts";
import { alertStaff } from "./staff-alerts.ts";
import { notifyCustomer } from "./notifications.ts";
import { changeTags, tagChanges } from "./tags.ts";
import { answers, writeAnswers } from "./answers.ts";
import { assignment } from "./assignment.ts";
import { checkCompany } from "./companies.ts";
import { z } from "zod";
import { Problem, missing } from "./http.ts";
import { audit } from "./audit.ts";
import type { Command } from "./commands.ts";

import { status, resolveStatus } from "./statuses.ts";
export { status };
export const priority = z.enum(["low", "normal", "high", "urgent"]);
export const properties = z
  .object({
    status: z.union([status, z.uuid()]).optional(),
    priority: priority.optional(),
    assignee_id: z.uuid().toLowerCase().nullable().optional(),
    group_id: z.uuid().toLowerCase().nullable().optional(),
    tags: tagChanges.optional(),
    answers: answers.optional(),
    type_id: z.uuid().nullable().optional(),
    form_version: z.number().int().nonnegative().optional(),
    company_id: z.uuid().nullable().optional(),
  })
  .strict()
  .refine((x) => Object.keys(x).some((k) => k !== "form_version"));

export type Status = z.infer<typeof status>;
type Properties = {
  status: Status;
  status_id: string | null;
  status_label: string | null;
  status_version: number | null;
  priority: z.infer<typeof priority>;
  assignee_id: string | null;
  group_id: string | null;
  company_id: string | null;
  type_id: string | null;
};
export type Ticket = Properties & {
  workspace_id: string;
  id: string;
  number: number;
  version: number;
  requester_id: string;
  subject: string;
  source: string;
  mailbox: string | null;
};
export const allowed: Record<Status, Status[]> = {
  open: ["pending", "resolved"],
  pending: ["open", "resolved"],
  resolved: ["open", "closed"],
  closed: [],
};
export function ticketId(params: unknown) {
  const value = z.object({ id: z.uuid() }).safeParse(params);
  return value.success ? value.data.id : missing();
}
export function matchVersion(value: unknown) {
  if (typeof value !== "string" || !/^"[1-9]\d{0,9}"$/.test(value))
    throw new Problem(428, "Supply the current version in If-Match");
  return Number(value.slice(1, -1));
}
export async function locked(ctx: Command, id: string, version?: number) {
  const { c, user } = ctx;
  const {
    rows: [row],
  } = await c.query<Ticket>(
    `SELECT * FROM tickets WHERE workspace_id=$1 AND id=$2
  AND CASE WHEN $4 THEN requester_id=$3 ELSE staff_can_read(workspace_id,$3,group_id,assignee_id) END FOR UPDATE`,
    [user.workspace_id, id, user.id, user.role === "requester"],
  );
  if (!row) missing();
  return checkVersion(row, version);
}
export function checkVersion(row: Ticket, version?: number) {
  if (version !== undefined && row.version !== version)
    throw new Problem(
      412,
      "Conversation changed. Refresh to review.",
      row.version,
    );
  return row;
}
export function state({
  status,
  status_id,
  status_label,
  status_version,
  priority,
  assignee_id,
  group_id,
  company_id,
  type_id,
}: Properties) {
  return {
    status,
    status_id,
    status_label,
    status_version,
    priority,
    assignee_id,
    group_id,
    company_id,
    type_id,
  };
}

export async function setProperties(
  ctx: Command,
  row: Ticket,
  patch: z.infer<typeof properties>,
  mode: "ordinary" | "preset" = "ordinary",
) {
  const { c, user, trace } = ctx;
  const w = user.workspace_id;
  if (row.status === "closed")
    throw new Problem(409, "Closed history is read-only");
  const targetState =
    patch.status === undefined ? null : await resolveStatus(c, w, patch.status);
  // Switching waiting reasons is not a lifecycle transition.
  if (
    targetState &&
    (targetState.status === row.status
      ? targetState.status_id === row.status_id
      : !allowed[row.status].includes(targetState.status))
  )
    throw new Problem(409, "Invalid status transition");
  if (patch.company_id) await checkCompany(c, w, patch.company_id);
  const before = state(row);
  const { tags, answers: values, form_version, ...updates } = patch;
  const after = { ...before, ...updates, ...targetState };
  if (values || patch.type_id !== undefined) {
    const answer_keys = await writeAnswers(
      ctx,
      { id: row.id, version: row.version + 1, type_id: after.type_id },
      form_version,
      values ?? {},
    );
    Object.assign(after, {
      answer_keys,
      form_version,
    });
  }
  if (targetState || values || patch.type_id !== undefined)
    await checkCompletion(
      ctx,
      row.id,
      after.type_id,
      targetState?.status ?? row.status,
    );
  if (tags) {
    const diff = await changeTags(ctx, row.id, tags);
    if (diff.added.length || diff.removed.length)
      Object.assign(after, { tags: diff });
    else if (!values && !Object.keys(updates).length) {
      const { id, number, version } = row;
      return { id, number, version, ...before };
    }
  }
  if (patch.assignee_id !== undefined || patch.group_id !== undefined) {
    const target = await assignment(c, w, before, patch);
    Object.assign(before, { group_name: target.previous });
    Object.assign(after, {
      group_name: target.label,
      group_id: target.group_id,
      assignee_id: target.assignee_id,
    });
  }
  const {
    rows: [ticket],
  } = await c.query(
    `UPDATE tickets SET status=$3,priority=$4,assignee_id=$5,company_id=$6,group_id=$7,status_id=$8,status_label=$9,status_version=$10,type_id=$11,
 version=version+1,updated_at=clock_timestamp() WHERE workspace_id=$1 AND id=$2
 RETURNING id,number,status,assignee_id,priority,version,company_id,group_id,status_id,status_label,status_version,type_id`,
    [
      w,
      row.id,
      after.status,
      after.priority,
      after.assignee_id,
      after.company_id,
      after.group_id,
      after.status_id,
      after.status_label,
      after.status_version,
      after.type_id,
    ],
  );
  await c.query(
    `INSERT INTO ticket_changes(workspace_id,ticket_id,version,actor_id,before_values,after_values)
 VALUES($1,$2,$3,$4,$5,$6)`,
    [w, row.id, ticket.version, user.id, before, after],
  );
  if (targetState)
    await resolutionChange(
      c,
      w,
      row.id,
      ticket.version,
      before.status,
      after.status,
    );
  if (after.assignee_id && before.assignee_id !== after.assignee_id)
    await alertStaff(ctx, row.id, ticket.version, "assigned");
  if (
    before.status !== after.status &&
    (before.status === "resolved" ||
      (mode === "ordinary" && after.status === "resolved"))
  )
    await surveyTransition(ctx, row.id, ticket.version, after.status);
  if (
    mode === "ordinary" &&
    before.status !== "resolved" &&
    after.status === "resolved"
  )
    await notifyCustomer(ctx, row.id, ticket.version, "resolved");
  if (
    mode === "ordinary" &&
    before.priority !== "urgent" &&
    after.priority === "urgent"
  )
    await enqueueSlack(c, w, row.id);
  if (before.status !== after.status) await planWaiting(c, w, ticket);
  await audit(c, trace, w, user.id, "ticket.updated", row.id);
  return ticket;
}
