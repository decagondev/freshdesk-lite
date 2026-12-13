import type { Pool } from "pg";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { actor } from "./identity.ts";

export type Diagnostic = {
  correlation: string;
  route: string;
  method: string;
  status: number;
  ms: number;
};
export function diagnostics(
  app: FastifyInstance,
  pool: Pool,
  record: (item: Diagnostic) => void,
) {
  app.addHook("onRequest", async (req, res) => {
    res.header("x-correlation-id", req.id);
  });
  app.addHook("onResponse", async (req, res) => {
    record({
      correlation: req.id,
      route: req.routeOptions.url ?? "unknown",
      method: req.method,
      status: res.statusCode,
      ms: Math.round(res.elapsedTime),
    });
  });
  app.get("/v1/admin/audit", async (req) => {
    const admin = await actor(pool, req, ["admin"]);
    const { before } = z
      .object({
        before: z
          .string()
          .regex(/^[1-9][0-9]{0,17}$/)
          .optional(),
      })
      .strict()
      .parse(req.query);
    const result = await pool.query(
      `SELECT * FROM audit_events WHERE workspace_id=$1 AND ($2::bigint IS NULL OR seq<$2)
    ORDER BY seq DESC LIMIT 51`,
      [admin.workspace_id, before ?? null],
    );
    return {
      events: result.rows.slice(0, 50),
      next: result.rows.length > 50 ? result.rows[49].seq : null,
    };
  });
}
