import { localDelivery } from "../ops/mailbox.ts";
import { database } from "./database.ts";
import { service } from "./server.ts";
const pool = database();
const app = service(
  pool,
  process.env.DESK_BUILD || "local",
  localDelivery,
  (entry) => console.log(JSON.stringify(entry)),
);
app.addHook("onClose", () => pool.end());
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => void app.close());
console.log(
  await app.listen({
    host: "127.0.0.1",
    port: Number(process.env.DESK_PORT || 4190),
  }),
);
