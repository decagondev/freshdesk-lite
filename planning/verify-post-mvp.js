// On-demand verification of the exact dependency graph. Daily audits use paginated REST.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { stories } from "./load.js";
import ids from "./issues.json" with { type: "json" };
import { repository } from "./ticket.js";
const [owner, name] = repository.split("/");
const post = stories.filter((s) => /^W[6-8]$/.test(s.wave));
const order = (a, b) => a - b;
let edges = 0;
for (let i = 0; i < post.length; i += 15) {
  const batch = post.slice(i, i + 15);
  const fields = batch
    .map(
      (s) =>
        s.id +
        ":issue(number:" +
        ids[s.id] +
        "){parent{number} blockedBy(first:50){totalCount nodes{number repository{nameWithOwner}}}}",
    )
    .join("\n");
  const query =
    'query {repository(owner:"' +
    owner +
    '",name:"' +
    name +
    '"){' +
    fields +
    "}}";
  const response = JSON.parse(
    execFileSync("gh", ["api", "graphql", "-f", "query=" + query], {
      encoding: "utf8",
    }),
  );
  for (const s of batch) {
    const issue = response.data.repository[s.id];
    assert.equal(issue.parent.number, ids[s.id[0]], s.id + " parent");
    assert.equal(issue.blockedBy.totalCount, s.deps.length, s.id + " count");
    const actual = issue.blockedBy.nodes.map((n) => {
      assert.equal(n.repository.nameWithOwner, repository);
      return n.number;
    });
    assert.deepEqual(
      actual.sort(order),
      s.deps.map((d) => ids[d]).sort(order),
      s.id + " blockers",
    );
    edges += actual.length;
  }
}
console.log(
  post.length +
    " post-MVP stories with matching parents and " +
    edges +
    " native dependencies",
);
