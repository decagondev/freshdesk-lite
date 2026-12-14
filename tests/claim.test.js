import test from "node:test";
import assert from "node:assert/strict";
import { claim } from "../planning/claim.js";
import { repository } from "../planning/ticket.js";
const api = "repos/" + repository + "/issues/";
function fixture({ refuse = false, blocked = false } = {}) {
  const items = [
    { number: 1, state: "open", labels: [{ name: "epic" }], assignees: [] },
    {
      number: 2,
      state: "open",
      labels: ["story", "P1", "size-M"].map((name) => ({ name })),
      assignees: [{ login: "colleague" }],
      parent_issue_url: "https://api.github.com/" + api + "1",
      milestone: { title: "W4" },
      issue_dependencies_summary: { blocked_by: blocked ? 1 : 0 },
    },
  ];
  const events = [],
    statuses = ["Todo", "Todo"];
  function run(binary, args) {
    assert.equal(binary, "gh");
    if (args[0] === "project") {
      assert.ok(
        items.every((i) => i.assignees.some((a) => a.login === "decagondev")),
      );
      events.push("move " + args[3]);
      statuses[Number(args[3]) - 1] = "In Progress";
      return "";
    }
    if (args[1] === "user") return JSON.stringify({ login: "decagondev" });
    if (args[1] === "--paginate")
      return JSON.stringify([
        items.map((item, i) => ({
          node_id: String(item.number),
          content_type: "Issue",
          fields: [{ id: 460163665, value: { name: { raw: statuses[i] } } }],
          content: {
            ...item,
            html_url:
              "https://github.com/" + repository + "/issues/" + item.number,
          },
        })),
      ]);
    assert.ok(args[1].startsWith(api));
    const [id, action] = args[1].slice(api.length).split("/");
    const item = items[Number(id) - 1];
    if (action === "assignees") {
      assert.deepEqual(args.slice(2), ["-f", "assignees[]=decagondev"]);
      events.push("add " + id);
      if (!refuse || id !== "2") item.assignees.push({ login: "decagondev" });
    }
    return JSON.stringify(item);
  }
  return { events, items, run };
}
test("claim establishes both assignees before moving, retains collaborators and tolerates retries", () => {
  const f = fixture();
  assert.deepEqual(claim(2, f.run), [1, 2]);
  claim(2, f.run);
  assert.deepEqual(f.events, ["add 1", "add 2", "move 1", "move 2"]);
  assert.equal(f.items[1].assignees[0].login, "colleague");
});
test("a missing assignment or open dependency prevents both moves", () => {
  for (const options of [{ refuse: true }, { blocked: true }]) {
    const f = fixture(options);
    assert.throws(() => claim(2, f.run));
    assert.ok(!f.events.some((event) => event.startsWith("move")));
  }
});
