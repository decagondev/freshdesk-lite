import { randomUUID } from "node:crypto";
import type { staged } from "./session.ts";
import { signature } from "../../app/mail/events.ts";
import { fetchNext, localReader } from "../../app/mail/inbound.ts";
import { threadNext } from "../../app/mail/threading.ts";
import assert from "node:assert/strict";
export async function inbound(
  s: Awaited<ReturnType<typeof staged>>,
  recipient: string,
  options: {
    from?: string;
    to?: string | null;
    verified?: boolean;
    subject?: string;
    headers?: string[];
    text?: string;
    id?: string;
  } = {},
) {
  const providerId = randomUUID();
  const address = options.from ?? "customer@local.example";
  const internetId = options.id ?? "<" + providerId + "@local.example>";
  const raw = [
    "From: " + address,
    ...(options.to === null ? [] : ["To: " + (options.to ?? recipient)]),
    "Subject: " + (options.subject ?? "Help"),
    "Message-ID: " + internetId,
    ...(options.headers ?? []),
    "",
    options.text ?? "Details",
  ].join("\r\n");
  const payload = JSON.stringify({
    account: "local",
    eventId: providerId,
    providerId,
    recipient,
  });
  const emit = () =>
    s.app.inject({
      url: "/v1/local/inbound",
      method: "POST",
      payload,
      headers: {
        "content-type": "application/json",
        "x-local-signature": signature(s.localMailKey, Buffer.from(payload)),
      },
    });
  await s.db.query(
    "INSERT INTO simulated_provider_mail(provider_id,payload) VALUES($1,$2)",
    [
      providerId,
      {
        providerId,
        recipient,
        raw,
        evidence: {
          verifiedAddress: address,
          aligned: options.verified ?? true,
          forwarded: false,
        },
      },
    ],
  );
  const process = async () => {
    assert.equal((await emit()).statusCode, 202);
    assert.equal((await fetchNext(s.db, localReader(s.db)))?.state, "ready");
    return threadNext(s.db);
  };
  return { emit, process, internetId, providerId };
}
