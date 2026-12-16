# Case collaboration

## Enable or withdraw case tools

Both tools start off. Set `DESK_CASE_LINKS=1` for relationships or `DESK_CASE_MERGES=1` for duplicate review and confirmation in the service environment. Restart the service and reload the ticket. Each setting affects all workspaces served by that process. Only the exact value `1` enables a tool. Clear the relevant setting and restart to remove its staff controls and command routes. Retain the schema and the merge ledger so old portal and email replies still reach the surviving ticket. See the [rollback rehearsal](optional-recovery.md).

## Link related requests

Open **Related requests** on a staff ticket. Enter the other ticket number in this workspace and a short reason. Keep the reason free of private details. Follow the resulting link to open the other conversation. To undo it from either side, expand **Remove link**, give a reason and select **Remove relationship**.

A relationship is visible only to staff who can currently read both tickets. Every request, including a repeated command, checks both sides. Reload after an access change. The customer portal, conversations and integration feeds do not display the relationship. No messages, files or notification recipients are copied. Ticket versions stay unchanged.

- A self-link is rejected. Linking A to B and B to A produces one pair. A different reason requires review of the existing link.
- Direct links can form a triangle. A link from A to B and a link from B to C never imply that A can see C.
- Removal keeps the reference, actor, times and reasons in the audit history. A later link gets a new reference so an old removal cannot undo it. Withdrawing the feature hides relationships and keeps the history table.

Staff use `GET /v1/agent/tickets/:id/links` to list visible links. POST to the same endpoint with an idempotency key, an action of `link` or `unlink`, the other ticket's number and the reason. Unlink requires the current relationship reference. The [service checks](../tests/service/case-links.test.ts) cover reverse requests, cycles and permission changes. The [mobile journey](../tests/journeys/case-links.test.ts) follows the relationship in both directions.
## Review a duplicate

Open the ticket you believe is a duplicate. Choose **Review a duplicate**, enter the number of the ticket to keep and select **Preview merge**. Confirm the heading for each ticket before proceeding. Editing the number clears the preview. A preview is read-only and requires staff access to both records.

Review the two requesters, additional mail participants, ownership, company, service deadlines, scheduled actions and open surveys. The file counts distinguish shared messages and staff-only notes. The preview contains no file content, names or private message text. Messages and documents stay on the original conversation with their original permissions. Future requester replies would go to the surviving conversation.

- Keep separate requests when requesters, companies, additional participants, teams or individual owners differ. Use a relationship for related work. Never broaden access to force a merge.
- The supported pairs are two portal tickets or two email tickets using the same mailbox. Closed history stays read-only.
- Resolve outstanding sends, delivery uncertainty, integration jobs and pending proposals before another preview. A reviewed email envelope remains immutable.

`POST /v1/agent/tickets/:id/merge-preview` takes the current ticket version, the other ticket number and optionally the expected other version. The response binds the review to the staff member, workspace and observed facts. A stale version requires refresh. Disabling merges withdraws preview and confirmation together. See the [service checks](../tests/service/merge-preview.test.ts) and [mobile review](../tests/journeys/merge-preview.test.ts).
## Commit a reviewed merge

An administrator or scoped lead with access to both tickets runs the preview, records the reason and confirms both audiences before selecting **Merge into**. A merge is a permanent routing decision. Use a reversible relationship when uncertain. The server locks both tickets in a consistent order, repeats the checks and rejects any changed review. A survivor that already receives merged replies cannot itself become a duplicate.

- The duplicate becomes a closed archive. The inbox and aggregate reports count the survivor only. Old URLs keep showing the original conversation. Staff references require visibility of both sides and the decision reason is staff only.
- No message, participant, grant or file moves. Waiting jobs are retired and leased jobs must pass their ticket version check. The duplicate leaves the active deadline list and its survey becomes invalid. No new resolution notice is sent.
- A requester using an old portal link posts to the survivor. A closed survivor uses the normal linked follow-up flow. Staff use the surviving link to continue work. Email accepts matching original or combined references when the reviewed pair, sender and mailbox agree. A subject alone never redirects mail.

### Recovery

For `POST /v1/agent/tickets/:id/merge` submit both versions, the survivor number, review fingerprint, reason and an idempotency key. After a response interruption retry the exact submission with the same key and identity. Inspect both links and the decision receipt. A fresh attempt after a conflict needs a new preview. A failed transaction leaves neither an archive nor a routing record. Keep the merge ledger and reply routing when disabling new commits. For an erroneous committed decision, stop further replies, preserve the recorded references and review both audiences with a supervisor before any correction. Restoring an older application alone would bypass routing.

[Race and recovery tests](../tests/service/merge.test.ts) cover duplicate effects, counts, grant boundaries, changed timers and mail routing. The [browser journey](../tests/journeys/merge.test.ts) follows the old customer link through a new reply.
## Hand off to a simulated tracker

Under **Connectors**, enable **Jira** for the workspace. The local ENG project includes one example, ENG-1. There is no network delivery. Open **Jira hand-off** on a visible ticket. Enter an existing key to link it, or leave the key blank to create an issue. Write a technical summary of up to 255 characters. Do not include customer information, credentials or private notes. Review it and confirm within 15 minutes. Editing clears the preview. A link keeps the reviewed summary locally and leaves the existing issue unchanged.

Run `npm.cmd run connectors` and refresh the ticket. The adapter receives only the workspace and operation identifiers, the requested key if present and the edited summary. A ticket can have one tracker reference alongside its existing GitHub reference. The worker rechecks access, ticket version and configuration. The portal has no tracker information.

| Status | What to do |
| --- | --- |
| Queued or sending | Wait for dispatch. An interrupted send becomes uncertain on a later pass. |
| Uncertain | Select **Check for existing issue** and run the worker. This asks the provider to look up the original operation. An inconclusive response stays uncertain. |
| Denied or absent | Review permissions and the key, then start a new preview. No automated retry creates an issue. |
| Linked | Keep the confirmed issue reference. |

Disable Jira to stop new hand-offs. A send already in flight can complete. Retain existing links, reconcile outstanding work after re-enabling, and leave GitHub enabled independently if needed. See [adapter tests](../tests/service/tracker.test.ts) for uncertain delivery and [mobile review](../tests/journeys/tracker.test.ts).
## Synchronise with the simulated ENG project

Enable sync on a linked ticket to see engineering updates. Each direction needs a deliberate action. **Set tracker** pushes the current ticket status. **Set ticket** applies a newer tracker status using the usual ticket workflow. This can trigger configured resolution notifications and surveys. It never appends a public reply. A closed ticket stays read-only. If an ordinary transition is unavailable, resolve it in the desk first.

| Ticket | Tracker |
| --- | --- |
| Open | `in_progress` |
| Pending | `waiting` |
| Resolved | `done` |

Under **Engineering sync**, select an eligible private note or a shareable tracker comment. Write a short excerpt, check the destination and confirm. A tracker comment becomes a private note only. A desk note shares only the edited excerpt with the simulated issue. Previews expire after 15 minutes and are bound to staff, ticket and version. Imported notes cannot be sent back. The panel shows up to 25 unreviewed tracker comments.

Administrators can supply synthetic events via `POST /v1/admin/tracker-events` using an idempotency key. Each event needs the linked issue key, a unique UUID in `id`, `origin` set to `tracker` and a `kind`. Status events carry an increasing integer `sequence` and a mapped `status`. Comment events carry `comment` and a boolean `private`. A private comment reserves its identifier without storing its text. Desk-origin echoes, repeated identifiers and older status updates have no new effect. No external webhook is installed.

**Pause sync** stops review and hides incoming items. Events can still arrive at the simulator. Resume to review the latest state. Disabling the connector pauses access across the workspace. Prior effects remain in the ledger. See [state and comment replay](../tests/service/tracker-sync.test.ts) and the [mobile excerpt journey](../tests/journeys/tracker-sync.test.ts).
