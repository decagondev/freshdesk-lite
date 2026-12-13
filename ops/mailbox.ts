import { createHash } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import type { DeliverLogin } from "../app/identity.ts";

function destination(workspace: string, email: string) {
  const key = createHash("sha256")
    .update(JSON.stringify([workspace, email]))
    .digest("hex");
  return ".local/mail/" + key;
}
// Synthetic local mailbox. Never expose this directory via HTTP.
export const localDelivery: DeliverLogin = async ({
  workspace,
  email,
  code,
}) => {
  await mkdir(".local/mail", { recursive: true });
  await writeFile(destination(workspace, email), code, { mode: 0o600 });
};
if (pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [workspace, address] = process.argv.slice(2);
  if (!workspace || !address) throw Error("Expected workspace and email");
  console.log(
    await readFile(destination(workspace, address.toLowerCase()), "utf8").catch(
      () => "Inbox empty",
    ),
  );
}
