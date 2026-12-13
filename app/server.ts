import Fastify from "fastify";
import type { Pool } from "pg";
import { ready } from "./database.ts";
import { setupHttp } from "./http.ts";
import { identity, type DeliverLogin } from "./identity.ts";

export function service(
  pool: Pool,
  build: string,
  deliver: DeliverLogin = async () => {
    throw Error("Delivery not configured");
  },
) {
  const app = Fastify({ bodyLimit: 64 * 1024 });
  setupHttp(app);
  app.register(async (routes) => {
    identity(routes, pool, deliver);
  });
  app.get("/live", async () => ({ alive: true }));
  app.get("/ready", async (_req, res) => {
    const ok = await ready(pool).catch(() => false);
    return res.code(ok ? 200 : 503).send({ ready: ok, build });
  });
  return app;
}
