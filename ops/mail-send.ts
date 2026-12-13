import { database } from "../app/database.ts";
import { dispatch } from "../app/mail/outbox.ts";
import { localSender } from "../app/mail/simulator.ts";
const db = database();
try {
  const provider = localSender(db);
  for (let i = 0; i < 25; i++) {
    const result = await dispatch(db, provider);
    if (!result) break;
    console.log(result);
  }
} finally {
  await db.end();
}
