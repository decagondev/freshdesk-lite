# Work from a ticket

Use this process for features, prototypes, research, tests, infrastructure, documentation and fixes. The [delivery board](https://github.com/users/decagondev/projects/15/views/2) tracks all scoped work. GitHub issues own status and acceptance. The repository carries a reviewable copy of scope.

## Before editing

1. Use Windows GitHub CLI. Confirm `gh api user --jq .login` returns `decagondev` and the checkout is `decagondev/freshdesk-lite`. Read the current devlog, open work, parent and dependencies. Respect other work in progress.
2. Select the applicable open child issue. If missing, create one **before working**, including outcome, boundaries, criteria and test evidence required. Give it the `story` label, priority, size, milestone and a native parent with the `epic` label. Add any applicable bug label, actual blockers and project 15 membership. A separate deliverable discovered during work belongs on the same board under its owning epic.
3. Run `npm.cmd run claim -- N` with the selected issue number. Assign `decagondev` to both the story and its open parent before either moves to **In Progress**. Keep existing co-assignees. Verify the assignment and status on GitHub. Keep Assignees visible in both Delivery and Epics. Retain ownership when closing work. Keep the active story count honest. Never mark unrelated features active merely because a prototype exists.
4. Start a branch from current main named `<issue number>-<description>`, for example `11-bootstrap-postgres`. Run `npm.cmd run ticket` before implementation. It checks the branch, ownership, open blockers, parent, priority, size, milestone and live board state. Resolve any mismatch at the source.

## While working

- Link new issues in `planning/issues.json` and add scope to `planning/stories.psv`. The story ID starts with its parent epic ID. Keep dependencies in order. Regenerate with `node planning/render.js`. Preserve existing acceptance criteria unless a scope change is agreed.
- Implement the ticket and its tests. Record progress, decisions, evidence and next steps in `DEVLOG.md`. Record defects, mitigation and regression checks in `BUGS_AND_MITIGATIONS.md`. A demo can satisfy a prototype ticket. Keep production requirements open until they pass on the intended implementation.
- Run `npm.cmd run board` to audit the plan against GitHub, then `npm.cmd run check` for backlog, smoke, regression, golden sets and browser checks. Run any additional wave-specific tests in [quality.md](docs/quality.md). Use synthetic inputs in evidence.

## Review and close

1. Commit with the issue number and push the branch. Open a PR into main using Windows GH. Include a standalone `Closes #<number>` line, scope, test results, residual risks and rollback. Do not push delivery commits directly to main.
2. The PR workflow checks branch and closing link, issue metadata, parent and local plan. The local commands check the private user project. Never assume a green PR verifies board status. Review the diff against the acceptance criteria and wait for CI. Fix failures and repeat. Honour any required reviews.
3. Merge after verification. Record the PR, commit and checks on the story. Confirm it closed as completed and move the card to **Done**. Run `npm.cmd run ticket -- --done <number>` and `npm.cmd run board`. The local closeout check regenerates the portable journal from GitHub. At the final product story of a wave it also deploys the static journal to the existing freshdesk-lite Cloudflare Worker. Review journal content for public use before merge and verify delivery per [the release procedure](docs/journal.md). Keep all actual support data and secrets out of these files. Confirm that the handover and status appear in the journal. Reconcile the project if a status update did not propagate. Keep each epic active until its children and exit criteria have been reviewed.
4. If blocked, record the cause and next action on the issue and devlog. Leave incomplete work open. Link earlier evidence from any related production issue and describe the remaining criteria.
