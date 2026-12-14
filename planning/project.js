import { execFileSync } from "node:child_process";
import { repository } from "./ticket.js";

// A single paginated REST projection supplies issue state and the Status field.
export function projectCards(run = execFileSync) {
  const pages = JSON.parse(
    run(
      "gh",
      [
        "api",
        "--paginate",
        "--slurp",
        "-H",
        "X-GitHub-Api-Version: 2026-03-10",
        "users/decagondev/projectsV2/15/items?per_page=100&fields[]=460163665",
      ],
      { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
    ),
  );
  return pages
    .flat()
    .filter(
      (i) =>
        i.content_type === "Issue" &&
        i.content?.html_url?.startsWith(
          "https://github.com/" + repository + "/issues/",
        ),
    )
    .map(({ content, fields, node_id }) => ({
      itemId: node_id,
      number: content.number,
      url: content.html_url,
      status: fields.find((f) => f.id === 460163665)?.value?.name?.raw,
      state: content.state,
      reason: content.state_reason,
    }));
}
export function journalStatus(card) {
  if (card.state === "closed")
    return card.reason === "completed" ? "Done" : "Deferred";
  return card.status === "In Progress" ? "In Progress" : "Open";
}
