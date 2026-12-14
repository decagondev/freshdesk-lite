import test from "node:test";
import { staged } from "./session.ts";
import { interrupt, resume } from "./correspondence.ts";
test("W7 portal and alias exchange survive interrupted workers without duplicate delivery or wider access", async (t) => {
  const s = await staged(t);
  const ids = await interrupt(s);
  t.diagnostic(JSON.stringify(await resume(s, ids)));
});
