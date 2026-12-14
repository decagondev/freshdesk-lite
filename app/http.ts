import { z } from "zod";
import type { FastifyInstance } from "fastify";
import cookies from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";

export class Problem extends Error {
  statusCode: number;
  version?: number;
  fieldErrors?: Record<string, string>;
  constructor(status: number, message: string, version?: number) {
    super(message);
    this.statusCode = status;
    this.version = version;
  }
}
export function missing(): never {
  throw new Problem(404, "Not found");
}
export function setupHttp(app: FastifyInstance) {
  app.register(cookies);
  app.register(rateLimit, { global: false });
  app.addHook("onRequest", async (req, res) => {
    res
      .header("cache-control", "no-store")
      .header("x-content-type-options", "nosniff")
      .header("referrer-policy", "no-referrer")
      .header(
        "content-security-policy",
        "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      );
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.host))
      throw new Problem(403, "Local staging only");
    if (!["GET", "HEAD"].includes(req.method)) {
      if (req.headers.origin && req.headers.origin !== "http://" + req.host)
        throw new Problem(403, "Origin refused");
      if (req.headers["content-type"]?.split(";")[0] !== "application/json")
        throw new Problem(415, "Send JSON");
    }
  });
  app.setErrorHandler((error, req, res) => {
    if (error instanceof z.ZodError)
      return res.code(400).send({
        error: "Invalid input",
        fields: error.issues.map((i) => i.path.join(".")),
      });
    const code = Number((error as { statusCode?: number }).statusCode);
    const status = code >= 400 && code <= 599 ? code : 500;
    res.code(status).send({
      ...(error instanceof Problem && error.fieldErrors
        ? { fieldErrors: error.fieldErrors }
        : {}),
      ...(error instanceof Problem && error.version
        ? { version: error.version }
        : {}),
      error:
        error instanceof Problem
          ? error.message
          : status >= 500
            ? "Service unavailable"
            : status === 429
              ? "Please retry later"
              : "Invalid request",
    });
  });
}
