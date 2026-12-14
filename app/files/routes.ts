import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { actor } from "../identity.ts";
import { audit } from "../audit.ts";
import { command } from "../commands.ts";
import { Problem } from "../http.ts";
import { complete, reserve, stagedBytes } from "./objects.ts";
import { policy, policySchema, screen } from "./screening.ts";
import { description, maxBytes, objects, type ObjectStore } from "./storage.ts";

export function documentRoutes(
  app: FastifyInstance,
  db: Pool,
  store: ObjectStore = objects,
) {
  const admin = "/v1/admin/documents";
  app.get(admin, async (req) => {
    const w = (await actor(db, req, ["admin"])).workspace_id;
    const { rows } = await db.query(
      `SELECT screening AS reason,count(*)::int AS count FROM private_objects
   WHERE workspace_id=$1 AND screening<>'clean' AND expires_at>now() GROUP BY screening ORDER BY screening`,
      [w],
    );
    return { policy: await policy(db, w), held: rows };
  });
  app.post(admin, async (req) => {
    const input = policySchema.parse(req.body);
    return command(
      db,
      req,
      ["admin"],
      "files.configure",
      input,
      async ({ c, user, trace }) => {
        const w = user.workspace_id;
        const result = await c.query(
          `UPDATE workspaces SET document_mode=$2,document_types=$3,document_limit=$4,document_version=document_version+1
    WHERE id=$1 AND document_version=$5 RETURNING document_version AS version`,
          [w, input.mode, input.types, input.limit, input.version],
        );
        if (!result.rowCount)
          throw new Problem(409, "Document policy changed. Refresh first.");
        await audit(c, trace, w, user.id, "files.configured", w);
        return result.rows[0];
      },
    );
  });
  const path = "/v1/documents";
  app.post(path, async (req) => {
    const input = description.parse(req.body);
    return command(
      db,
      req,
      ["admin", "agent", "requester"],
      "files.reserve",
      input,
      async (ctx) => {
        if ((await policy(ctx.c, ctx.user.workspace_id, true)).mode === "off")
          throw new Problem(409, "Document uploads are off.");
        return reserve(ctx, input);
      },
    );
  });
  app.post(path + "/:id/complete", { bodyLimit: 1450000 }, async (req) => {
    const { id } = z.strictObject({ id: z.uuid() }).parse(req.params);
    const input = z
      .strictObject({
        base64: z
          .string()
          .max(Math.ceil(maxBytes / 3) * 4)
          .min(4),
      })
      .parse(req.body);
    const bytes = Buffer.from(input.base64, "base64");
    if (bytes.toString("base64") !== input.base64)
      throw new Problem(400, "Invalid document encoding.");
    return command(
      db,
      req,
      ["admin", "agent", "requester"],
      "files.complete:" + id,
      input,
      async (ctx) => {
        const { c, user, trace } = ctx;
        const w = user.workspace_id;
        const p = await policy(c, w, true);
        if (p.mode === "off")
          throw new Problem(409, "Document uploads are off.");
        await complete(ctx, id, bytes, store);
        const {
          rows: [info],
        } = await c.query(
          "SELECT * FROM private_objects WHERE workspace_id=$1 AND id=$2",
          [w, id],
        );
        const screening = await screen(
          p,
          info,
          await stagedBytes(c, w, user.id, id, store),
        );
        await c.query(
          "UPDATE private_objects SET screening=$3,screened_version=$4 WHERE workspace_id=$1 AND id=$2",
          [w, id, screening, p.version],
        );
        await audit(c, trace, w, user.id, "files." + screening, id);
        return { id, screening };
      },
    );
  });
}
