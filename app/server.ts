import { documentRoutes } from "./files/routes.ts";
import type { ObjectStore } from "./files/storage.ts";
import { attachments } from "./attachments.ts";
import { mailboxes } from "./mail/mailboxes.ts";
import { mailEvents } from "./mail/events.ts";
import { notifications } from "./notifications.ts";
import { mailReview } from "./mail/review.ts";
import { classificationRoutes } from "./classify.ts";
import { presence } from "./presence.ts";
import { capabilityRoutes } from "./capabilities.ts";
import { presets } from "./presets.ts";
import { ratings } from "./ratings.ts";
import { draftRoutes } from "./drafts.ts";
import { evidenceRoutes } from "./evidence.ts";
import { syncRoutes } from "./connectors/tracker-sync.ts";
import { trackerRoutes } from "./connectors/tracker-routes.ts";
import { issueRoutes } from "./connectors/issues.ts";
import { subscriptionRoutes } from "./integration/subscriptions.ts";
import { writeRoutes } from "./integration/writes.ts";
import { readRoutes } from "./integration/reads.ts";
import { clientRoutes } from "./integration/clients.ts";
import { connectors } from "./connectors/admin.ts";
import { routing } from "./routing.ts";
import { references } from "./references.ts";
import { internal } from "./internal.ts";
import { knowledge } from "./knowledge.ts";
import { snippets } from "./snippets.ts";
import { batchRoutes } from "./batch.ts";
import { inbox } from "./inbox.ts";
import { contactLinks } from "./contact-links.ts";
import { fieldRoutes } from "./fields.ts";
import { formRoutes } from "./forms.ts";
import { mergeRoutes } from "./merge.ts";
import { previewRoutes } from "./merge-preview.ts";
import { linkRoutes } from "./case-links.ts";
import { reportRoutes } from "./reports.ts";
import { feedbackRoutes } from "./feedback.ts";
import { surveyRoutes } from "./surveys.ts";
import { warningRoutes } from "./deadlines/warnings.ts";
import { targetRoutes } from "./deadlines/target-routes.ts";
import { calendarRoutes } from "./deadlines/calendar-routes.ts";
import { scheduleRoutes } from "./schedule/routes.ts";
import { statuses } from "./statuses.ts";
import { staffAccess } from "./staff-access.ts";
import { groups } from "./groups.ts";
import { companies } from "./companies.ts";
import { contacts } from "./contacts.ts";
import { voice } from "./voice.ts";
import { calls } from "./calls.ts";
import { chat } from "./chat.ts";
import { widget } from "./widget.ts";
import { web } from "./web.ts";
import { ticketRoutes } from "./tickets.ts";
import { randomUUID } from "node:crypto";
import { diagnostics, type Diagnostic } from "./diagnostics.ts";
import Fastify from "fastify";
import type { Pool } from "pg";
import { ready } from "./database.ts";
import { setupHttp } from "./http.ts";
import { identity, type DeliverLogin } from "./identity.ts";

export type CaseTools = { links?: boolean; merges?: boolean };

export function service(
  pool: Pool,
  build: string,
  deliver: DeliverLogin = async () => {
    throw Error("Delivery not configured");
  },
  record: (entry: Diagnostic) => void = () => {},
  localMailKey?: Buffer,
  store?: ObjectStore,
  presenceTime?: () => number,
  cases: CaseTools = {
    links: process.env.DESK_CASE_LINKS === "1",
    merges: process.env.DESK_CASE_MERGES === "1",
  },
) {
  const app = Fastify({
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    bodyLimit: 64 * 1024,
  });
  diagnostics(app, pool, record);
  setupHttp(app);
  app.register(async (routes) => {
    if (localMailKey) mailEvents(routes, pool, localMailKey);
    identity(routes, pool, deliver);
    attachments(routes, pool);
    documentRoutes(routes, pool, store);
    ticketRoutes(routes, pool, store);
    inbox(routes, pool);
    batchRoutes(routes, pool);
    knowledge(routes, pool);
    internal(routes, pool);
    references(routes, pool);
    routing(routes, pool);
    capabilityRoutes(routes, pool);
    connectors(routes, pool);
    clientRoutes(routes, pool);
    readRoutes(routes, pool, store);
    writeRoutes(routes, pool);
    subscriptionRoutes(routes, pool);
    issueRoutes(routes, pool);
    trackerRoutes(routes, pool);
    syncRoutes(routes, pool);
    evidenceRoutes(routes, pool);
    draftRoutes(routes, pool);
    ratings(routes, pool);
    presets(routes, pool);
    presence(routes, pool, presenceTime);
    classificationRoutes(routes, pool);
    snippets(routes, pool);
    mailReview(routes, pool);
    mailboxes(routes, pool);
    notifications(routes, pool);
    web(routes, pool);
    widget(routes, pool, deliver);
    chat(routes, pool);
    calls(routes, pool);
    voice(routes, pool);
    contacts(routes, pool);
    companies(routes, pool);
    groups(routes, pool);
    staffAccess(routes, pool);
    statuses(routes, pool);
    scheduleRoutes(routes, pool);
    calendarRoutes(routes, pool);
    targetRoutes(routes, pool);
    warningRoutes(routes, pool);
    surveyRoutes(routes, pool);
    feedbackRoutes(routes, pool);
    reportRoutes(routes, pool);
    if (cases.links) linkRoutes(routes, pool);
    if (cases.merges) {
      previewRoutes(routes, pool);
      mergeRoutes(routes, pool);
    }
    formRoutes(routes, pool);
    fieldRoutes(routes, pool);
    contactLinks(routes, pool);
  });
  app.get("/live", async () => ({ alive: true }));
  app.get("/ready", async (_req, res) => {
    const ok = await ready(pool).catch(() => false);
    return res.code(ok ? 200 : 503).send({ ready: ok, build });
  });
  return app;
}
