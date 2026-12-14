import { database } from "../app/database.ts";
import { configureVoice, receiveCall } from "../app/voice.ts";
const [action, workspace, call, state, at] = process.argv.slice(2);
const db = database();
try {
  if ((action === "on" || action === "off") && workspace) {
    await configureVoice(db, workspace, action === "on");
    console.log("Local call simulation", action);
  } else if (action === "event" && workspace && call && state)
    console.log(
      await receiveCall(db, workspace, {
        call,
        state,
        at: at ?? new Date().toISOString(),
      }),
    );
  else
    throw Error(
      "Use on/off workspace or event workspace callId ringing/missed/completed [ISO time]",
    );
} finally {
  await db.end();
}
