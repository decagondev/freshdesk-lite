import { database } from "../app/database.ts";
import { localProvider } from "../app/connectors/events.ts";
import { dispatch } from "../app/connectors/worker.ts";
const db = database();
try {
  const local = localProvider(db);
  for (let count = 0; count < 50; count++) {
    const state = await dispatch(db, local);
    if (!state) break;
    console.log("Simulated delivery", state);
  }
} finally {
  await db.end();
}
