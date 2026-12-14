import { dispatchNotice } from "../app/notifications.ts";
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
  for (let i = 0; i < 25; i++) {
    const notice = await dispatchNotice(db);
    if (!notice) break;
    console.log(notice);
  }
} finally {
  await db.end();
}
