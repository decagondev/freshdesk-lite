import test from "node:test";
import assert from "node:assert/strict";
import { rehearse } from "../../ops/mail-pilot.ts";
import { sender, checkRoute, parseMail } from "../../app/mail/provider.ts";

test("two local provider profiles round trip the actual generated IDs and folded headers", async () => {
  const report = await rehearse();
  assert.equal(report.results.length, 2);
  assert.equal(report.externalDelivery, false);
  assert.equal(new Set(report.results.map((r) => r.sent.messageId)).size, 2);
  assert.ok(
    Object.values(
      checkRoute({
        mx: "unknown",
        returnPath: "unknown",
        spf: "other",
        dkim: "other",
        dmarc: "fail",
        tls: false,
      }),
    ).every((v) => !v),
  );
});
test("only independent evidence of one unambiguous sender permits routing", async () => {
  const verifiedAddress = "maya@north.example";
  const evidence = { verifiedAddress, aligned: true, forwarded: false };
  const message = await parseMail(
    "From: " +
      verifiedAddress +
      "\r\nAuthentication-Results: pass\r\n\r\nHello",
  );
  assert.equal(sender(message, evidence), verifiedAddress);
  for (const e of [
    undefined,
    { ...evidence, aligned: false },
    { ...evidence, forwarded: true },
    { ...evidence, verifiedAddress: "different@north.example" },
  ])
    assert.equal(sender(message, e), null);
  for (const extra of [
    "From: a@north.example",
    "Reply-To: other@north.example",
  ])
    assert.equal(
      sender(
        await parseMail(
          "From: " + verifiedAddress + "\r\n" + extra + "\r\n\r\nHi",
        ),
        evidence,
      ),
      null,
    );
});
