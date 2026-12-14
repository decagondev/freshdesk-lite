import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { staged } from "./session.ts";
import { mailbox } from "../../app/mail/provider.ts";
import { SimulatedMail } from "../../app/mail/simulator.ts";
import { fetchNext } from "../../app/mail/inbound.ts";
import { threadNext } from "../../app/mail/threading.ts";

const fixtures = JSON.parse(readFileSync("evals/thread.json", "utf8"));
type Mail = {
  sender?: string;
  parents?: string[];
  hint?: string;
  trusted?: boolean;
  automated?: boolean;
  subject?: string;
  body?: string;
  raw?: string;
};
test("all labelled decisions through MIME, scoped links and the staged ticket lifecycle", async (t) => {
  const { db, login, call, mailbox: logins } = await staged(t);
  const alternate = "other@pilot.north.example";
  const registered = await call(
    "POST",
    "/v1/admin/mailboxes",
    await login("admin"),
    {
      action: "register",
      address: alternate,
      sender: alternate,
      group_id: null,
      aliases: [],
    },
    { "idempotency-key": "alternate" },
  );
  assert.equal(registered.statusCode, 200, registered.body);
  const provider = new SimulatedMail();
  const ids = new Map<string, string>();
  async function deliver(name: string, mail: Mail = {}, destination = mailbox) {
    const providerId = randomUUID();
    const verifiedAddress = (mail.sender ?? "maya") + "@north.example";
    const raw = [
      "From: " + verifiedAddress,
      "To: " + destination,
      "Message-ID: <" + name + "@north.example>",
      "Subject: " +
        (mail.subject ?? "Statement") +
        (mail.hint ? " #" + mail.hint.slice(1) : ""),
      ...(mail.parents?.length
        ? [
            "References: " +
              mail.parents
                .map((p) => "<" + p + "@north.example>")
                .join("\r\n "),
            "In-Reply-To: <" + mail.parents.at(-1) + "@north.example>",
          ]
        : []),
      ...(mail.automated ? ["Auto-Submitted: auto-replied"] : []),
      ...(mail.raw ? [mail.raw] : []),
      "",
      mail.body ?? "Example",
    ].join("\r\n");
    provider.messages.set(providerId, {
      providerId,
      raw,
      recipient: destination,
      evidence:
        mail.trusted === false
          ? undefined
          : { verifiedAddress, forwarded: false, aligned: true },
    });
    await db.query(
      `INSERT INTO inbound_mail(workspace_id,account,provider_id,mailbox)
    SELECT id,'local',$1,$2 FROM workspaces WHERE slug='north'`,
      [providerId, destination],
    );
    const fetched = await fetchNext(db, provider);
    if (fetched?.state === "held")
      return { state: "held", reason: fetched.reason, ticketId: undefined };
    return (await threadNext(db))!;
  }
  for (const ticket of fixtures.base.tickets) {
    const result = await deliver(
      ticket.ids[0],
      { sender: ticket.requester },
      ticket.mailbox === "help" ? mailbox : alternate,
    );
    assert.equal(result.reason, "new");
    ids.set(ticket.id, result.ticketId);
    await db.query("UPDATE tickets SET status=$1 WHERE id=$2", [
      ticket.state,
      result.ticketId,
    ]);
  }
  for (const { id, input, expected } of fixtures.cases) {
    const mail = { ...input };
    if (input.duplicate) await deliver(id, mail);
    const result = await deliver(id, mail);
    if (result.state === "held") assert.equal(expected, "review", id);
    else if (result.state === "ignored")
      assert.equal(
        expected,
        result.reason === "automated" ? "ignore" : "duplicate",
        id,
      );
    else {
      const [decision, reference] = expected.split(":");
      assert.equal(result.reason, decision, id);
      const {
        rows: [ticket],
      } = await db.query("SELECT * FROM tickets WHERE id=$1", [
        result.ticketId,
      ]);
      assert.equal(ticket.status, "open");
      assert.equal(ticket.source, "email");
      if (reference)
        assert.equal(
          decision === "followup" ? ticket.follows_id : result.ticketId,
          ids.get(reference),
          id,
        );
    }
  }
  assert.equal(fixtures.cases.length, 17);
  for (const [name, input] of Object.entries({
    collision: { body: "changed" },
    broken: { raw: "References: missing" },
    stripped: { subject: "Re: Statement" },
    differentCase: { parents: ["One"] },
    several: { subject: "Question #1 #2", parents: ["one"] },
  })) {
    const outcome = await deliver(name === "collision" ? "one" : name, input);
    assert.equal(outcome.state, "held", name);
  }
  const person = await login();
  assert.equal(
    (await call("GET", "/v1/me/tickets", person)).json().tickets.length,
    0,
  );
  const staff = await login("agent");
  const ticket = (
    await call("GET", "/v1/agent/tickets/" + ids.get("T1"), staff)
  ).json();
  assert.equal(ticket.email, "maya@north.example");
  assert.equal(ticket.messages.length, 4);
  const count = logins.length;
  await call("POST", "/v1/login", "", {
    workspace: "north",
    email: "maya@north.example",
  });
  assert.equal(logins.length, count);
  assert.equal(await threadNext(db), null);
});
