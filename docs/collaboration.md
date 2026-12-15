# Case collaboration

## Link related requests

Open **Related requests** on a staff ticket. Enter the other ticket number in this workspace and a short reason. Keep the reason free of private details. Follow the resulting link to open the other conversation. To undo it from either side, expand **Remove link**, give a reason and select **Remove relationship**.

A relationship is visible only to staff who can currently read both tickets. Every request, including a repeated command, checks both sides. Reload after an access change. The customer portal, conversations and integration feeds do not display the relationship. No messages, files or notification recipients are copied. Ticket versions stay unchanged.

- A self-link is rejected. Linking A to B and B to A produces one pair. A different reason requires review of the existing link.
- Direct links can form a triangle. A link from A to B and a link from B to C never imply that A can see C.
- Removal keeps the reference, actor, times and reasons in the audit history. A later link gets a new reference so an old removal cannot undo it. Withdrawing the feature requires restoring the previous application build and keeping the history table.

Staff use `GET /v1/agent/tickets/:id/links` to list visible links. POST to the same endpoint with an idempotency key, an action of `link` or `unlink`, the other ticket's number and the reason. Unlink requires the current relationship reference. The [service checks](../tests/service/case-links.test.ts) cover reverse requests, cycles and permission changes. The [mobile journey](../tests/journeys/case-links.test.ts) follows the relationship in both directions.
## Review a duplicate

Open the ticket you believe is a duplicate. Choose **Review a duplicate**, enter the number of the ticket to keep and select **Preview merge**. Confirm the heading for each ticket before proceeding. Editing the number clears the preview. A preview is read-only and requires staff access to both records.

Review the two requesters, additional mail participants, ownership, company, service deadlines, scheduled actions and open surveys. The file counts distinguish shared messages and staff-only notes. The preview contains no file content, names or private message text. Messages and documents stay on the original conversation with their original permissions. Future requester replies would go to the surviving conversation.

- Keep separate requests when requesters, companies, additional participants, teams or individual owners differ. Use a relationship for related work. Never broaden access to force a merge.
- The supported pairs are two portal tickets or two email tickets using the same mailbox. Closed history stays read-only.
- Resolve outstanding sends, delivery uncertainty, integration jobs and pending proposals before another preview. A reviewed email envelope remains immutable.

`POST /v1/agent/tickets/:id/merge-preview` takes the current ticket version, the other ticket number and optionally the expected other version. The response binds the review to the staff member, workspace and observed facts. A stale version requires refresh. To withdraw preview, restore the prior application. No data migration is needed. See the [service checks](../tests/service/merge-preview.test.ts) and [mobile review](../tests/journeys/merge-preview.test.ts).
