import { readFileSync } from "node:fs";
import { configure } from "./form-fixture.ts";
import type { staged } from "./session.ts";
import { product } from "./tree-fixture.ts";
import { files } from "./documents.ts";
export const ledger = JSON.parse(readFileSync("evals/workload.json", "utf8"));
export async function workload(s: Awaited<ReturnType<typeof staged>>) {
  const { db, call, login } = s,
    { post } = files(s);
  const { admin, config, amount, type_id, publish } = await configure(
    s,
    "north",
    "Devices",
    { ...product, filterable: true },
  );
  const staff = await login("agent");
  const { id: who, workspace_id: w } = (
    await call("GET", "/v1/me", staff)
  ).json();
  const team = (
    await post("/v1/agent/groups", admin, {
      action: "create",
      name: "Support",
      roster: [{ id: who, lead: true }],
    })
  ).json().id;
  const ids: string[] = [];
  for (const [at, status, owned, value] of ledger.tickets) {
    const {
      rows: [row],
    } = await db.query(
      `INSERT INTO tickets(workspace_id,number,subject,requester_id,created_at,status,assignee_id,group_id,type_id)
 SELECT workspace_id,$2,'Example',id,$3,$4,$5,$6,$7 FROM members WHERE workspace_id=$1 AND role='requester' RETURNING id`,
      [w, ids.length + 1, at, status, owned ? who : null, team, type_id],
    );
    ids.push(row.id);
    if (value)
      await db.query(
        "INSERT INTO ticket_answers(workspace_id,ticket_id,field_id,value,form_version) VALUES($1,$2,$3,$4,$5)",
        [w, row.id, amount.id, JSON.stringify(value), config.version],
      );
  }
  const toggle = (enabled = true, cookie = admin) =>
    post("/v1/admin/reporting", cookie, { enabled });
  const path = "/v1/agent/reports?" + new URLSearchParams(ledger.period);
  const get = (suffix = "", cookie = admin) =>
    call("GET", path + suffix, cookie);
  const lead = () =>
    db.query(
      "UPDATE members SET staff_scope='lead',allow_unassigned=true WHERE id=$1",
      [who],
    );
  const retire = () =>
    publish("fields", {
      type_id,
      id: amount.id,
      version: config.version,
      field: { ...product, active: false, filterable: true },
    });
  return {
    admin,
    ids,
    staff,
    team,
    lead,
    retire,
    get,
    toggle,
    path,
    type_id,
    field: amount.id,
  };
}
