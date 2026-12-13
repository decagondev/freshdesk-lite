import { articles, suggest } from "./policy.js";

export const actors = { maya: "Maya", sam: "Sam", agent: "Alex" };
export const templates = [
  "Thanks for reaching out, {name}. I’m looking into request #{id}.",
  "Hi {name}, could you share what happened just before the problem started?",
];

function field(input, max = 3000) {
  if (typeof input !== "string" || !input.trim() || input.length > max)
    throw new Error("Enter between 1 and " + max + " characters.");
  return input.trim();
}

export function makeDesk() {
  const tickets = [];
  let clock = 0;
  return function handle(actor, command = {}) {
    if (!Object.hasOwn(actors, actor)) throw new Error("Unknown demo role.");
    const staff = actor === "agent";
    const readable = (t) => staff || t.owner === actor;
    const { action, id, body, subject, version } = command;
    const ticket = tickets.find((t) => t.id === id && readable(t));
    if (action === "create" && !staff) {
      tickets.push({
        id: 1001 + tickets.length,
        owner: actor,
        subject: field(subject, 120),
        state: "open",
        claimed: false,
        version: 1,
        updated: ++clock,
        messages: [{ by: actor, kind: "public", body: field(body) }],
      });
    } else if (action && action !== "list") {
      if (!ticket) throw new Error("Request unavailable.");
      if (staff && action === "suggest") {
        const question = ticket.messages.findLast(
          (m) => m.by === ticket.owner,
        ).body;
        return suggest({ question, space: "demo" });
      }
      if (staff && version !== ticket.version)
        throw new Error("Conversation changed. Refresh before continuing.");
      if (staff && action === "claim" && !ticket.claimed) ticket.claimed = true;
      else if (staff && action === "resolve" && ticket.state !== "resolved")
        ticket.state = "resolved";
      else if (action === "reply" || (staff && action === "note")) {
        ticket.messages.push({
          by: actor,
          kind: action === "note" ? "private" : "public",
          body: field(body),
        });
        if (!staff) ticket.state = "open";
      } else throw new Error("Action unavailable.");
      ticket.version++;
      ticket.updated = ++clock;
    }
    const visible = tickets.filter(readable);
    return {
      tickets: staff
        ? structuredClone(visible.sort((a, b) => b.updated - a.updated))
        : visible.reverse().map(({ id, subject, messages, state }) => ({
            id,
            subject,
            state,
            messages: messages
              .filter((m) => m.kind === "public")
              .map((m) => ({ ...m })),
          })),
      articles: articles
        .filter((a) => a.published && a.space === "demo")
        .map(({ id, title, text }) => ({ id, title, text })),
      ...(staff ? { templates, actors } : {}),
    };
  };
}
