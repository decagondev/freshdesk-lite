import { test } from "node:test";
import { journey } from "./browser.ts";
import { desks } from "./desks.ts";
test("W6 product and severity desks retain history after reverting to simple intake", async (t) => {
  const run = await desks(await journey(t));
  await run.reset();
});
