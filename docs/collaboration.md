# Case collaboration

## Link related requests

Open **Related requests** on a staff ticket. Enter the other ticket number in this workspace and a short reason. Keep the reason free of private details. Follow the resulting link to open the other conversation. To undo it from either side, expand **Remove link**, give a reason and select **Remove relationship**.

A relationship is visible only to staff who can currently read both tickets. Every request, including a repeated command, checks both sides. Reload after an access change. The customer portal, conversations and integration feeds do not display the relationship. No messages, files or notification recipients are copied. Ticket versions stay unchanged.

- A self-link is rejected. Linking A to B and B to A produces one pair. A different reason requires review of the existing link.
- Direct links can form a triangle. A link from A to B and a link from B to C never imply that A can see C.
- Removal keeps the reference, actor, times and reasons in the audit history. A later link gets a new reference so an old removal cannot undo it. Withdrawing the feature requires restoring the previous application build and keeping the history table.

Staff use `GET /v1/agent/tickets/:id/links` to list visible links. POST to the same endpoint with an idempotency key, an action of `link` or `unlink`, the other ticket's number and the reason. Unlink requires the current relationship reference. The [service checks](../tests/service/case-links.test.ts) cover reverse requests, cycles and permission changes. The [mobile journey](../tests/journeys/case-links.test.ts) follows the relationship in both directions.
