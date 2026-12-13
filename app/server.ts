import Fastify from "fastify";
import type { Pool } from "pg";
import { ready } from "./database.ts";

export function service(pool: Pool, build: string) {
  const app = Fastify({ bodyLimit: 64 * 1024 });
  app.get("/live", async () => ({ alive: true }));
  app.get("/ready", async (_req, res) => {
    const ok = await ready(pool).catch(() => false);
    return res.code(ok ? 200 : 503).send({ ready: ok, build });
  });
  return app;
}
