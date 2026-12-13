import assert from "node:assert/strict";
import {
  checkRoute,
  domain,
  mailbox,
  parseMail,
  sender,
} from "../app/mail/provider.ts";
import { SimulatedMail } from "../app/mail/simulator.ts";

export async function rehearse() {
  const transport = new SimulatedMail();
  const checks = checkRoute({
    mx: "inbound.simulator.example",
    returnPath: "bounce@" + domain,
    spf: domain,
    dkim: domain,
    dmarc: "pass",
    tls: true,
  });
  assert.ok(Object.values(checks).every(Boolean));
  const results = [];
  for (const profile of ["gmail", "outlook"]) {
    const to = "tester@" + profile + ".example";
    const sent = await transport.send(profile, {
      to,
      subject: "Statement question",
      text: "How can we help?",
      parents: [],
    });
    const outbound = await transport.fetch(sent.providerId);
    const original = await parseMail(outbound.raw);
    assert.equal(original.messageId, sent.messageId);
    assert.equal(original.from?.address, mailbox);
    assert.equal(original.to?.[0].address, to);
    const inboundId = "sim-reply-" + profile;
    const replyId = "<reply@" + profile + ".example>";
    const raw = [
      "From: " + to,
      "To: " + mailbox,
      "Message-ID: " + replyId,
      "Subject: Re: Statement question",
      "In-Reply-To: " + original.messageId,
      "References:" +
        (profile === "outlook" ? "\r\n\t" : " ") +
        original.messageId,
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Please check December.",
    ].join("\r\n");
    transport.messages.set(inboundId, {
      providerId: inboundId,
      recipient: mailbox,
      raw,
      evidence: { verifiedAddress: to, aligned: true, forwarded: false },
    });
    const received = await transport.fetch(inboundId);
    const message = await parseMail(received.raw);
    assert.equal(message.inReplyTo, sent.messageId);
    assert.equal(message.references?.trim(), sent.messageId);
    assert.equal(message.messageId, replyId);
    assert.equal(sender(message, received.evidence), to);
    assert.equal(sender(message, undefined), null);
    results.push({
      profile,
      sent,
      inboundId,
      replyId,
      transportHeaders: outbound.raw.split("\r\n\r\n")[0],
      replyHeaders: received.raw.split("\r\n\r\n")[0],
    });
  }
  return {
    mode: "simulation",
    externalDelivery: false,
    liveGate: 87,
    checks,
    results,
  };
}
