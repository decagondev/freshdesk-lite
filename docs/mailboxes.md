# Simulated mailboxes

Open **Mail operations** as an administrator and choose **Register mailbox**. Enter a primary address, up to twelve comma-separated aliases, a permitted sender and an optional active default group. Use reserved .example addresses only. The sender must be the primary address or one of the aliases. The primary address is the default sender.

## How intake works

- The local simulator routes on the delivery envelope. Primary addresses and aliases share one case-insensitive registry across workspaces. An address can belong to one mailbox only, even when paused.
- The receipt keeps the actual envelope and the canonical mailbox separately. A mismatch between provider evidence and the recorded recipient is held for review. Delivery retries reuse the original job.
- An active default group applies to new requests. When the group is retired during intake, new tickets arrive without a group. A routing rule cannot assign someone outside the selected group.
- The ticket records its receiving mailbox independently of the current group. Changing the default affects future requests only. A reply through another alias of the same mailbox may continue the same thread when sender and references match.

## Recovery

Pause a mailbox to ask the simulator to retry new deliveries. Already accepted inbound jobs retain their route. Change or clear the default group, then resume when ready. Keep the registry, ticket history and envelope evidence. Sender and address ownership stay fixed. Use a new identity for a different set of addresses.

This is a simulated provider. Registering an address does not establish domain ownership or configure live forwarding.

## Reply routing

The reply composer shows both the receiving mailbox and the permitted sender. Assigning a ticket to a different person or team does not change either. The queued reply stores the sender and the thread references. The local simulator uses the sender for From and Reply-To. The original pilot jobs retain their original envelopes.

Pausing a mailbox holds its queued replies and customer notifications without consuming new attempts. An attempt already handed to the provider may finish. Check the pending count under Mail operations and the delivery history on the ticket before resuming. For rollback, pause dispatch and retain the mailbox registry and queued snapshots. Do not dispatch new mailbox jobs through a single-address worker.

The [two-address test](../evals/mailboxes.json) uses the same customer, subject and original message identifier for both conversations. The service suite checks both outbound envelopes, their return threads and pause behaviour.
## Incoming participants

Staff see the additional To and CC addresses for each incoming message. Display names are dropped, addresses are lowercased and repeated entries appear once, with To taking precedence. The author, receiving address and workspace aliases are excluded. BCC is never imported. Missing headers leave no list.

A message with more than 20 distinct additional addresses before workspace alias filtering, or a participant header longer than 8,192 characters, is held for review. A change of participants on a replayed message identifier is also held. [Examples](../evals/mail-participants.json) cover duplicates, aliases, groups and missing headers.

Being copied grants no portal access, login, author identity or automatic reply. Only the original verified sender can continue the thread automatically. For rollback, hide the staff list and stop recording new participants. Retain the existing per-message rows for audit.
