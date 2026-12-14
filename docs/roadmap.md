# Delivery method

Use thin vertical slices. One story should produce an observable behaviour, a failure path and repeatable evidence. Use an epic for the outcome, a feature for a capability and a wave for the release decision. Some stories deliver one feature. Larger features span multiple stories. All estimates are relative, with no staffing or date assumptions.

[Delivery board](https://github.com/users/decagondev/projects/15/views/2) · [Epic progress](https://github.com/users/decagondev/projects/15/views/3) · [Milestones](https://github.com/decagondev/freshdesk-lite/milestones) · [Full acceptance criteria](backlog.md)

## Recorded delivery

The [closed B0 milestone](https://github.com/decagondev/freshdesk-lite/milestone/7) records ten previously delivered items under their existing epics. Its evidence covers research, planning, the workflow lab, quality checks and the runtime fix. B0 is a historical baseline outside the six MVP waves. The [prior-work label](https://github.com/decagondev/freshdesk-lite/issues?q=is%3Aissue%20label%3Aprior-work) identifies open stories with reusable evidence. Each explains the remaining scope.

The [devlog website epic](https://github.com/decagondev/freshdesk-lite/issues/64) tracks D01–08 independently from the product waves. It presents these same delivery records in a standalone site.

## Slices and sequencing

[Post-MVP waves W6–W8](post-mvp.md) follow the original 38 stories below. The first post-MVP story has explicit blockers for the outstanding MVP branches. Live verification stays separate.

| Wave | Slice | Stories | Demonstration and stopping point |
| --- | --- | --- | --- |
| W0 | Delivery discipline | F06 | Reconcile earlier commits and check issue, branch, PR and board linkage. |
| W0 | Trust and recovery | F01–04 | Start with two isolated workspaces, observe a change and restore without sending. Keep the lab separate. |
| W1 | Intake | T01, P01 | A verified customer can submit once, retry and obtain a reference. |
| W1 | Triage | T02, I01, I03 | Two agents race for one row. One wins, the other can resume searching. |
| W1 | Answer and follow-up | T03, P02, I02, F05 | Resolve the same conversation end to end. A customer sees only public content. This is the first usable portal pilot. |
| W2 | Inbound | M01–03 | Confirm a pilot domain, durably ingest and safely thread or hold. |
| W2 | Outbound | M04–06 | Round-trip controlled mail and recover from provider uncertainty. This is the first email helpdesk release. |
| W2 | Optional files | M07 | Accept a bounded screenshot only after visibility and handling checks. Defer without blocking the mailbox. |
| W3 | Self-service | K01–02 | Publish, find and withdraw an article. Can proceed after the portal pilot, independently of mail. |
| W3 | Repeated replies | K03–04 | Reuse approved wording with edited placeholders. Can begin after I02. |
| W3 | Optional assistance | A01–04 | Retrieve, generate, review and separately qualify. Release knowledge and templates even if drafts remain disabled. |
| W4 | Optional routing | R01–02 | Demonstrate a high-frequency assignment decision in preview before applying it. |
| W4 | Optional connectors | X01–03 | Prove reliable event delivery, then enable only the requested Slack or GitHub adapter. |
| W5 | Optional widget | C01–02 | Offer accessible offline intake before scheduling a staffed chat pilot. |
| W5 | Optional messaging and voice | C03–05 | Test a single messaging channel, manual callbacks and only then provider voice events. |

The first implementation issue is [F01](https://github.com/decagondev/freshdesk-lite/issues/11). After F03, take F04 and T01 as independent work. Finish the portal gate before customer mail. Dependencies describe technical prerequisites. A wave gate additionally controls release. A story lacking a dependency on an earlier wave can be prototyped earlier.

## How to run the board

Follow [the ticket-first workflow](../AGENTS.md) for all work. Use In Progress on an epic once its first child starts. Use In Progress on a child only while its work is underway. Keep completed work visible in Done. Add a linked, scoped child for each independently delivered prototype or investigation.

- **P0** blocks the first portal or email pilot. **P1** improves the core experience or requires its own feature gate. **P2** is optional and should have evidence of demand before activation. **S** is a focused change with one principal boundary. **M** spans multiple boundaries or includes a failure drill. Split an M if it cannot be reviewed as one demonstrable change.
- **Ready** means predecessors are satisfied, test data exists, acceptance is unambiguous and any external account or cost is approved. Pull the earliest ready priority, assign one accountable owner and move to In Progress. Keep one active implementation story per engineer by default.
- **Done** means the story's observable criteria pass, code and migrations have review, tests cover negative paths, CI passes and monitoring and rollback are described where relevant. Link the PR to the issue, update the devlog, record defects and close the story. Close an epic after reviewing children and explicit deferrals.
- **At wave end** run the [release gate](quality.md), review usage and defects, and choose release, rollback or defer. Track lead time and rework before forecasting dates. A green local lab does not complete a production story.

## Keeping plans aligned

GitHub owns status, discussions, PRs and assignees. The tracked pipe-separated files in [planning](../planning) preserve initial scope and acceptance text. To amend scope, update both the relevant issue and the row in a reviewed change. Add a stable ID to issues.json for new work. Keep dependencies earlier in stories.psv, avoid literal pipe characters in fields and run `node planning/render.js`. CI checks that the generated backlog matches. Rendering makes no GitHub writes.

For a new story use the issue template, set its parent, milestone, priority and size, add any native blocking relationships and put it on the delivery project. Validate the active account using `gh api user --jq .login` on Windows before changing the remote. The board filters by the story label. The all-items table also shows parent epics.
## Claiming work

Use `npm.cmd run claim -- N` with the selected story number in the Windows checkout. The command checks the signed-in account, issue, parent and blockers. It adds decagondev to the parent and child without removing collaborators before changing status. It then re-reads both items. Retry the same command if interrupted. Use `npm.cmd run ticket` on the issue branch as usual. The branch gate, CI and closure audit check both owners.

Both the [Delivery board](https://github.com/users/decagondev/projects/15/views/2) and [Epics table](https://github.com/users/decagondev/projects/15/views/3) show the GitHub Assignees field. A card can hide an existing assignment if this view setting is switched off. Restore the field on the saved view to make it visible again. Retain assignments on completed work and leave upcoming items unclaimed until work begins. Y0 records delivery process maintenance independently of product waves.
