import test from "node:test";
import { pilot } from "./portal-pilot.ts";
import { chromium, firefox, webkit } from "@playwright/test";
import { journey } from "./browser.ts";

for (const engine of process.env.PORTAL_MATRIX === "1"
  ? [chromium, firefox, webkit]
  : [chromium]) {
  test(
    engine.name() +
      " · complete portal pilot with three staff and one customer",
    async (t) => {
      const s = await journey(t, engine);
      t.diagnostic(engine.name() + " " + s.browser.version());
      await pilot(s);
    },
  );
}
