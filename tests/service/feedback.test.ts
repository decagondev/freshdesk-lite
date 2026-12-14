import assert from "node:assert/strict";
import { test } from "node:test";
import { staged } from "./session.ts";
import { emailTicket, due } from "./email.ts";
import { dispatch } from "../../app/mail/outbox.ts";
import { signature } from "../../app/mail/events.ts";
import { localSender } from "../../app/mail/simulator.ts";

for (const terminal of ["bounce", "complaint"]) {
  test(
    terminal +
      " blocks later replies and retries despite duplicate and late delivery events",
    async (t) => {
      const { app, call, login, localMailKey, db } = await staged(t);
      const staff = await login("agent");
      const url = "/v1/agent/tickets/" + (await emailTicket(db));
      const queue = (n: number, kind = "replies") =>
        call(
          "POST",
          url + "/" + kind,
          staff,
          { body: "Question " + n },
          { "if-match": '"' + n + '"', "idempotency-key": kind + n },
        );
      const sender = localSender(db);
      async function emit(
        providerId: string,
        eventId: string,
        outcome: string,
        recipient = "maya@north.example",
        invalid = false,
      ) {
        const payload = JSON.stringify({
          providerId,
          eventId,
          outcome,
          recipient,
        });
        const res = await app.inject({
          method: "POST",
          url: "/v1/local/feedback",
          payload,
          headers: {
            "content-type": "application/json",
            "x-local-signature": invalid
              ? "wrong"
              : signature(localMailKey, Buffer.from(payload)),
          },
        });
        return res.statusCode;
      }
      await queue(1);
      let id = "";
      await dispatch(db, {
        async send(key, mail) {
          const accepted = await sender.send(key, mail);
          id = accepted.providerId;
          assert.equal(await emit(id, "early", "deferred"), 202);
          return accepted;
        },
      });
      const read = async () => (await call("GET", url, staff)).json();
      assert.equal((await read()).messages[1].delivery, "deferred");
      assert.equal(
        await emit(id, "no", "bounce", "maya@north.example", true),
        403,
      );
      await emit(id, "other", "complaint", "other@north.example");
      await emit(id, "success", "delivered");
      await emit(id, "late", "deferred");
      assert.equal((await read()).messages[1].delivery, "delivered");
      assert.equal((await queue(2)).statusCode, 201);
      await dispatch(db, {
        async send() {
          throw Error("Offline");
        },
      });
      assert.equal((await queue(3)).statusCode, 201);
      await Promise.all([
        emit(id, "hold", terminal),
        emit(id, "hold", terminal),
      ]);
      await emit(id, "later", "delivered");
      await due(db);
      const blocked = await dispatch(db, sender);
      assert.equal(blocked?.state, "suppressed");
      assert.match(blocked?.action ?? "", /review/);
      const current = await read();
      assert.equal(current.suppressed, terminal);
      assert.equal(current.messages[1].feedback.length, 5);
      assert.equal(current.messages[1].delivery, terminal);
      assert.equal(current.messages[2].delivery, "suppressed");
      assert.equal(current.messages[3].delivery, "suppressed");
      assert.equal((await queue(4)).statusCode, 409);
      assert.equal((await queue(4, "notes")).statusCode, 201);
      assert.equal(
        (await db.query("SELECT * FROM simulated_deliveries")).rowCount,
        1,
      );
      assert.equal(
        (await db.query("SELECT * FROM mail_feedback WHERE job_id IS NULL"))
          .rowCount,
        1,
      );
    },
  );
}
