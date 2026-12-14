import { database } from "../app/database.ts";
import { dispatchMessage, configureMessaging } from "../app/messaging.ts";
import { receiveMessage } from "../app/messaging-inbound.ts";
const [action, workspace, providerId, sender, conversation, ...parts] =
  process.argv.slice(2);
const db = database();
try {
  if (action === "dispatch")
    console.log((await dispatchMessage(db)) ?? "No due messages");
  else if (["on", "off"].includes(action) && workspace) {
    await configureMessaging(db, workspace, action === "on");
    console.log("Local messaging", action);
  } else if (
    ["opt_in", "opt_out", "message"].includes(action) &&
    workspace &&
    providerId &&
    sender
  ) {
    const input = {
      kind: action,
      providerId,
      sender,
      verified: true,
      ...(action === "message" ? { conversation, text: parts.join(" ") } : {}),
    };
    console.log(await receiveMessage(db, workspace, input));
  } else
    throw Error(
      "Use on/off workspace, opt_in/opt_out workspace event sender, message workspace event sender conversation text, or dispatch",
    );
} finally {
  await db.end();
}
