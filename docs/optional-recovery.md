# W8 · Recover a desk with optional features

The [release rehearsal](https://github.com/decagondev/freshdesk-lite/issues/180) asks whether staff can keep answering requests after optional modules stop. A switch can stop new actions. It cannot recall messages, reverse an approved merge or undo an external effect.

## Run the rehearsal

Use Node 24, local Docker Compose and the pinned Chromium browser from [quality setup](quality.md). Start staging with `npm.cmd run stage`. Run `npm.cmd run pilot:w8` with no other performance workload. Only use synthetic fixtures. The [drill](../tests/service/optional.drill.ts) rejects other database addresses. It creates a new test schema and a separate generated restore database for each configuration. It removes both at the end. The full run writes aggregate measurements to `.local/w8-results.json` only after all profiles pass. Check the exit status and file time before using results.

Each individual configuration includes its prerequisites. For example, alerts need clocks and a calendar, tracker sync needs a link and suggested ratings need a draft. The combined configuration enables the full set. Intermediate combinations beyond these 16 configurations remain untested by this drill.

1. Create a synthetic desk and sign in from two workspaces. Check the staff timeline, private guide boundary, retry behaviour and visible controls. Use the [labelled four-ticket history](../evals/service-outcomes.json) in the combined scenario. Compare report response times, resolutions, reopenings, missing ratings and target outcomes with those labels.
2. Seed up to 10,000 records. Open the staff ticket at 380 pixels and measure 100 inbox and 100 timeline reads with ten concurrent signed-in readers. A merged pair keeps both records and counts once in the inbox. Require each p95 below one second.
3. Stop the test app. Dump only that schema and restore into an empty database in a single transaction. Compare the row counts and ordered content fingerprints of every table, the tracker sequence and database readiness. Reject a mismatch before changing anything. The 60-second lab limit covers restore and verification only.
4. Clear copied sessions, login challenges and file grants. Sign in again. Compare report measures and access with the original. Restart with case commands off, disable workspace features and check the pending jobs. Compare the preserved ledgers and repeat the browser and load checks.
5. Run the [MVP journey](../tests/journeys/portal-pilot.ts) on the combined restored database after rollback. Verify requester intake, competing claims, handoff, workspace isolation, a private note, a public reply, resolution, reopening, closure and a linked follow-up.

The [short service regression](../tests/service/optional.test.ts) runs in CI on every change. It also checks that a reply on an archived link reaches the surviving ticket exactly once after shutdown. The full Docker matrix runs separately. For private file recovery use the [W7 drill](correspondence-recovery.md).

## Safe rollback order

Keep delivery workers paused during restore. Start from matching schema and service versions. Inspect the current workspace and revisions before each change. If a revision conflicts, reload and review it. Never apply fixture IDs or counters to another desk.

| Area | Action | Verify before resuming work |
| --- | --- | --- |
| [Case tools](collaboration.md) | Clear the two independent service settings and restart all instances. | Staff routes are unavailable. Original conversations, approved destinations and audit records remain. |
| Engineering | Pause ticket sync before disabling Jira. Check any in-flight operation against its existing reference. | A queued create becomes denied without a provider call. Keep uncertain work for reconciliation. |
| [Deadlines](deadlines.md) | Stop targets and alerts together, then disable the calendar. Process stale jobs with delivery isolated. | No live clocks, deadline effects or notifications. Historical intervals remain. |
| [Feedback and reports](feedback.md) | Turn off surveys and reporting. | Open invitations expire. Submitted answers remain intact. Reports are unavailable. |
| [Staff tools](productivity.md) | Disable guidance, ratings, classification, presets and presence. Return the synthetic draft budget to zero. | Restricted text stays out of public search and suggestions. Old presets cannot run. |
| Specialist routing | Disable the rules before removing test capabilities. Clear the test default form and retire the test type. | Existing assignments and answers remain. A plain request succeeds. |

Do not resume dispatch on an unexplained mismatch, unexpected recipient, private disclosure or unknown delivery state. Preserve the evidence, record the failing step and investigate against the last verified backup. Do not replay a create as a recovery strategy. This exercise never connects a live provider. Real mailbox, human draft review, integration and channel verification remain separate.
## Evidence from 16 December 2026

Windows 10.0.26300, Ryzen 7 3700X, Node v24.14.1, Compose PostgreSQL 17.12, Chromium and loopback HTTP. All 16 restores matched 102 table fingerprints and the tracker sequence. The combined run preserved 27 clock intervals, cancelled four pending deadline actions and denied one pending tracker create with zero provider calls. The labelled report showed three first answers averaging 80 elapsed minutes and two currently resolved cases averaging 360 minutes. No external delivery took place.

The columns show milliseconds. Read each p95 pair as inbox then timeline. The first pair uses the enabled configuration. The second uses the restored database after withdrawal. Local timing varies with host load.

| Profile | Restore and verification | Enabled p95 | Restored defaults p95 |
| --- | ---: | ---: | ---: |
| calendar | 2729 | 136 / 101 | 340 / 206 |
| targets | 2501 | 124 / 86 | 116 / 114 |
| alerts | 2743 | 146 / 120 | 131 / 95 |
| surveys | 2453 | 118 / 80 | 103 / 94 |
| reporting | 2397 | 143 / 129 | 101 / 94 |
| links | 2503 | 111 / 76 | 126 / 122 |
| merges | 2986 | 130 / 90 | 132 / 103 |
| tracker | 2672 | 133 / 106 | 105 / 89 |
| sync | 2583 | 120 / 81 | 119 / 97 |
| internal | 2514 | 110 / 79 | 117 / 104 |
| ratings | 2632 | 142 / 85 | 107 / 89 |
| classification | 2577 | 205 / 100 | 120 / 93 |
| presets | 2651 | 125 / 87 | 129 / 89 |
| presence | 3001 | 150 / 120 | 163 / 114 |
| routing | 2634 | 144 / 88 | 104 / 81 |
| combined | 2693 | 115 / 79 | 236 / 132 |

The full matrix took 4 minutes 40 seconds. The portal pilot completed after restore. Real operating limits, backup retention, provider reconciliation and external acceptance require separate evidence.
