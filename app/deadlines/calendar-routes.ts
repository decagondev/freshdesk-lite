import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { actor } from "../identity.ts";
import { command } from "../commands.ts";
import { audit } from "../audit.ts";
import { Problem, missing } from "../http.ts";
import {
  definition,
  localDate,
  preview,
  validate,
  type Calendar,
} from "./calendar.ts";
export type CalendarVersion = {
  revision: number;
  enabled: boolean;
  definition: Calendar;
  created_at: Date;
};
export async function currentCalendar(
  db: Pool | PoolClient,
  w: string,
  revision?: number,
) {
  const {
    rows: [item],
  } = await db.query<CalendarVersion>(
    "SELECT revision,enabled,definition,created_at FROM service_calendars WHERE workspace_id=$1 AND ($2::int IS NULL OR revision=$2) ORDER BY revision DESC LIMIT 1",
    [w, revision ?? null],
  );
  return item ?? null;
}
const input = z.strictObject({
  revision: z.number().int().nonnegative(),
  enabled: z.boolean(),
  definition,
});
export function calendarRoutes(app: FastifyInstance, db: Pool) {
  const path = "/v1/admin/calendar";
  app.get(path, async (req) => {
    const { workspace_id: w } = await actor(db, req, ["admin"]);
    const { revision } = z
      .strictObject({
        revision: z.coerce.number().int().min(1).max(2147483647).optional(),
      })
      .parse(req.query);
    const item = await currentCalendar(db, w, revision);
    if (revision && !item) missing();
    return item ?? { revision: 0, enabled: false, definition: null };
  });
  app.post(path + "/preview", async (req) => {
    await actor(db, req, ["admin"]);
    const draft = z
      .strictObject({ definition, from: localDate })
      .parse(req.body);
    return preview(validate(draft.definition), draft.from);
  });
  app.post(path, async (req) => {
    const data = input.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "calendar.publish",
      data,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        validate(data.definition);
        await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [w]);
        const last = await currentCalendar(c, w);
        if (data.revision !== (last?.revision ?? 0))
          throw new Problem(
            409,
            "Calendar changed. Reload and review the latest shifts.",
          );
        const revision = data.revision + 1;
        await c.query(
          "INSERT INTO service_calendars(workspace_id,revision,enabled,definition,actor_id) VALUES($1,$2,$3,$4,$5)",
          [w, revision, data.enabled, data.definition, user.id],
        );
        await audit(
          c,
          trace,
          w,
          user.id,
          data.enabled ? "calendar.enabled" : "calendar.disabled",
          w,
        );
        return { revision, enabled: data.enabled };
      },
    );
  });
}
