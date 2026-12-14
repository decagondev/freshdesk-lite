import { database } from "../app/database.ts";
import { localProvider } from "../app/connectors/events.ts";
import { dispatchIssue } from "../app/connectors/issues.ts";
import { dispatch } from "../app/connectors/worker.ts";
const db = database();
try {
  const local = localProvider(db);
  for (let count = 0; count < 50; count++) {
    const state = await dispatch(db, local);
    const issue = await dispatchIssue(db);
    if (!state && !issue) break;
    if (state) console.log("Simulated delivery", state);
    if (issue) console.log("Simulated escalation", issue);
  }
} finally {
  await db.end();
}
