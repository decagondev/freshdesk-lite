import { database } from "../app/database.ts";
import { localProvider } from "../app/connectors/events.ts";
import { dispatchTracker } from "../app/connectors/tracker.ts";
import { dispatchIssue } from "../app/connectors/issues.ts";
import { dispatch } from "../app/connectors/worker.ts";
import {
  prepareReferences,
  deliverReference,
} from "../app/integration/delivery.ts";
const db = database();
try {
  const local = localProvider(db);
  for (let count = 0; count < 50; count++) {
    const state = await dispatch(db, local);
    const issue = await dispatchIssue(db);
    const tracker = await dispatchTracker(db);
    if (tracker) console.log("Simulated tracker", tracker);
    const prepared = await prepareReferences(db);
    const event = await deliverReference(db);
    if (!tracker && !state && !issue && !prepared && !event) break;
    if (event) console.log("Simulated change", event);
    if (state) console.log("Simulated delivery", state);
    if (issue) console.log("Simulated escalation", issue);
  }
} finally {
  await db.end();
}
