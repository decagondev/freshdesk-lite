import { threadNext } from "../app/mail/threading.ts";
import { randomBytes, randomUUID } from "node:crypto";
import { database } from "../app/database.ts";
import { service } from "../app/server.ts";
import { mailbox } from "../app/mail/provider.ts";
import { signature } from "../app/mail/events.ts";
import { localReader, fetchNext } from "../app/mail/inbound.ts";

const db = database();
const localKey = randomBytes(32);
const app = service(db, "local-mail", undefined, undefined, localKey);
try {
  if (process.argv.includes("--sample")) {
    const providerId = randomUUID(),
      verifiedAddress = "requester@north.example";
    const raw = [
      "From: " + verifiedAddress,
      "To: " + mailbox,
      "Message-ID: <" + providerId + "@north.example>",
      "Subject: Statement request",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Could you check my statement?",
    ].join("\r\n");
    await db.query(
      "INSERT INTO simulated_provider_mail(provider_id,payload) VALUES($1,$2)",
      [
        providerId,
        {
          providerId,
          recipient: mailbox,
          raw,
          evidence: { verifiedAddress, aligned: true, forwarded: false },
        },
      ],
    );
    const payload = JSON.stringify({
      account: "local",
      eventId: randomUUID(),
      recipient: mailbox,
      providerId,
    });
    const res = await app.inject({
      method: "POST",
      url: "/v1/local/inbound",
      payload,
      headers: {
        "content-type": "application/json",
        "x-local-signature": signature(localKey, Buffer.from(payload)),
      },
    });
    if (res.statusCode !== 202) throw Error("Simulation rejected");
    console.log("One synthetic message queued.");
  }
  const reader = localReader(db);
  for (let i = 0; i < 25; i++) {
    const result = await fetchNext(db, reader);
    if (!result) break;
    console.log(result);
  }
  for (let i = 0; i < 25; i++) {
    const decision = await threadNext(db);
    if (!decision) break;
    console.log(decision);
  }
} finally {
  await app.close();
  await db.end();
}
