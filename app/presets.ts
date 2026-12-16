import { randomBytes, createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { command, type Command } from "./commands.ts";
import { actor } from "./identity.ts";
import { audit } from "./audit.ts";
import { tx } from "./database.ts";
import { forms } from "./forms.ts";
import { validValue } from "./fields.ts";
import {
  locked,
  priority,
  setProperties,
  ticketId,
  type Ticket,
} from "./lifecycle.ts";
import { Problem, missing } from "./http.ts";
import { renderSnippet } from "./snippets.ts";
import { rosterLock } from "./assignment.ts";

const version = z.number().int().positive();
const actions = z
  .strictObject({
    priority: priority.optional(),
    status: z.enum(["open", "pending", "resolved"]).optional(),
    answer: z
      .strictObject({
        field: z.uuid(),
        value: z.union([z.boolean(), z.string().max(40)]),
      })
      .optional(),
    snippet: z.uuid().optional(),
  })
  .refine((a) => Object.keys(a).length > 0);
type Actions = z.infer<typeof actions>;
const existing = { id: z.uuid(), version };
const input = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create"),
    version,
    name: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[^\0\r\n]*$/),
    actions,
  }),
  z.strictObject({ action: z.literal("archive"), ...existing }),
  z.strictObject({ action: z.literal("preview"), ...existing }),
  z.strictObject({
    action: z.literal("apply"),
    ...existing,
    expires: z.number().int().positive(),
    proof: z.string().regex(/^[0-9a-f]{64}$/),
  }),
]);

async function scope(ctx: Command, id: string, version?: number) {
  const { user, c } = ctx,
    w = user.workspace_id;
  await rosterLock(c, w, false);
  const row = await locked(ctx, id, version);
  if (row.status === "closed")
    throw new Problem(409, "Closed history is read-only.");
  const {
    rows: [desk],
  } = await c.query(
    "SELECT presets_enabled FROM workspaces WHERE id=$1 FOR SHARE",
    [w],
  );
  if (!desk.presets_enabled) throw new Problem(409, "Action presets are off.");
  const {
    rows: [membership],
  } = await c.query(
    `SELECT gm.lead FROM group_members gm JOIN support_groups g
 ON (g.workspace_id,g.id)=(gm.workspace_id,gm.group_id) AND g.active
 WHERE gm.workspace_id=$1 AND gm.group_id=$2 AND gm.member_id=$3`,
    [w, row.group_id, user.id],
  );
  if (user.role !== "admin" && row.group_id && !membership) missing();
  return {
    row,
    manager: user.role === "admin" || Boolean(membership?.lead),
    keys: [w, row.group_id, row.type_id],
  };
}
const filter =
  "workspace_id=$1 AND group_id IS NOT DISTINCT FROM $2 AND type_id IS NOT DISTINCT FROM $3 AND NOT archived";

async function describe({ c, user }: Command, t: Ticket, a: Actions) {
  const w = user.workspace_id;
  const config = await forms(c, w);
  let answer: string | null = null;
  if (a.answer) {
    const { field, value } = a.answer;
    const f = config.fields.find(
      (x) => x.id === field && x.type_id === t.type_id,
    );
    // A preset cannot implicitly clear a dependent branch or carry free text.
    if (
      !f ||
      !f.active ||
      f.visibility === "hidden" ||
      !(f.kind === "checkbox" || f.kind === "choice") ||
      config.fields.some(
        (child) => child.kind === "choice" && child.parent_id === field,
      ) ||
      !validValue(f, value)
    )
      throw new Problem(
        422,
        "Select a current checkbox or final choice on this form.",
      );
    answer =
      f.label +
      " → " +
      (f.kind === "checkbox"
        ? value
          ? "Yes"
          : "No"
        : f.options.find((o) => o.key === value)!.label);
  }
  let text = "",
    snippetVersion = 0;
  if (a.snippet) {
    if (t.source === "phone")
      throw new Problem(422, "Phone tickets cannot receive a reply draft.");
    const {
      rows: [snippet],
    } = await c.query(
      `SELECT s.version,s.body,CASE WHEN m.channel IS NULL THEN m.name END AS requester
 FROM snippets s JOIN members m ON (s.workspace_id,m.id)=(m.workspace_id,$3)
 WHERE s.workspace_id=$1 AND s.id=$2 AND NOT s.archived AND s.owner_id IS NULL FOR SHARE OF s,m`,
      [w, a.snippet, t.requester_id],
    );
    if (!snippet)
      throw new Problem(409, "Team reply unavailable. Review the preset.");
    text = renderSnippet({ ...snippet, number: t.number }, user);
    snippetVersion = snippet.version;
  }
  return {
    formVersion: config.version,
    priority: a.priority,
    status: a.status,
    answer,
    text,
    snippetVersion,
  };
}
export function presets(app: FastifyInstance, db: Pool) {
  const path = "/v1/agent/tickets/:id/presets",
    admin = "/v1/admin/presets";
  const secret = randomBytes(32);
  const sign = (parts: unknown[]) =>
    createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex");
  app.get(admin, async (req) => {
    const u = await actor(db, req, ["admin"]);
    return (
      await db.query(
        "SELECT presets_enabled AS enabled FROM workspaces WHERE id=$1",
        [u.workspace_id],
      )
    ).rows[0];
  });
  app.post(admin, async (req) => {
    const data = z.strictObject({ enabled: z.boolean() }).parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "presets.configure",
      data,
      async ({ c, user, trace }) => {
        await c.query("UPDATE workspaces SET presets_enabled=$2 WHERE id=$1", [
          user.workspace_id,
          data.enabled,
        ]);
        await audit(
          c,
          trace,
          user.workspace_id,
          user.id,
          data.enabled ? "presets.enabled" : "presets.disabled",
          user.workspace_id,
        );
        return data;
      },
    );
  });
  app.get(path, async (req) =>
    tx(db, async (c) => {
      const user = await actor(c, req, ["admin", "agent"]);
      const { manager, keys } = await scope(
        { c, user, trace: req.id },
        ticketId(req.params),
      );
      const list = (
        await c.query(
          "SELECT id,name FROM action_presets WHERE " +
            filter +
            " ORDER BY name,id",
          keys,
        )
      ).rows;
      return { manager, list };
    }),
  );
  app.post(path, async (req) => {
    const ticket = ticketId(req.params),
      data = input.parse(req.body);
    async function processPreset(ctx: Command) {
      const { user, c, trace } = ctx,
        w = user.workspace_id;
      const { row, manager, keys } = await scope(ctx, ticket, data.version);
      if (data.action === "create" || data.action === "archive") {
        if (!manager) throw new Problem(403, "Team lead required.");
        let id: string;
        if (data.action === "create") {
          await describe(ctx, row, data.actions);
          id = (
            await c.query(
              "INSERT INTO action_presets(workspace_id,group_id,type_id,name,actions,creator) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
              [...keys, data.name, data.actions, user.id],
            )
          ).rows[0].id;
        } else {
          if (
            !(
              await c.query(
                "UPDATE action_presets SET archived=true WHERE " +
                  filter +
                  " AND id=$4",
                [...keys, data.id],
              )
            ).rowCount
          )
            missing();
          id = data.id;
        }
        await audit(c, trace, w, user.id, "presets." + data.action, id);
        return { id };
      }
      const {
        rows: [saved],
      } = await c.query(
        "SELECT actions FROM action_presets WHERE " +
          filter +
          " AND id=$4 FOR SHARE",
        [...keys, data.id],
      );
      if (!saved) missing();
      const a = actions.parse(saved.actions);
      const plan = await describe(ctx, row, a);
      const preview = data.action === "preview";
      const expires = preview ? Date.now() + 600000 : data.expires;
      const proof = sign([
        w,
        user.id,
        ticket,
        row.version,
        data.id,
        plan,
        expires,
      ]);
      if (!preview && (expires < Date.now() || proof !== data.proof))
        throw new Problem(409, "Preset or saved reply changed. Preview again.");
      // Run the normal validator and workflow inside a savepoint. No provider calls.
      if (preview) await c.query("SAVEPOINT dry_run");
      const patch = {
        ...(a.priority && a.priority !== row.priority
          ? { priority: a.priority }
          : {}),
        ...(a.status && a.status !== (row.status_id ?? row.status)
          ? { status: a.status }
          : {}),
        ...(a.answer
          ? {
              answers: { [a.answer.field]: a.answer.value },
              form_version: plan.formVersion,
            }
          : {}),
      };
      const changed = Object.keys(patch).length
        ? await setProperties(ctx, row, patch, "preset")
        : row;
      if (preview) {
        await c.query("ROLLBACK TO SAVEPOINT dry_run");
        return {
          plan,
          review: { id: data.id, version: row.version, expires, proof },
        };
      }
      await audit(c, trace, w, user.id, "presets.applied", data.id);
      return { version: changed.version };
    }
    if (data.action === "preview")
      return tx(db, async (c) =>
        processPreset({
          c,
          user: await actor(c, req, ["admin", "agent"]),
          trace: req.id,
        }),
      );
    return command(
      db,
      req,
      ["admin", "agent"],
      "presets." + data.action,
      { ticket, ...data },
      processPreset,
      async (ctx) => {
        const { manager } = await scope(ctx, ticket);
        if (data.action !== "apply" && !manager)
          throw new Problem(403, "Team lead required.");
      },
    );
  });
}
