# Simulated mailboxes

Open **Mail operations** as an administrator and choose **Register mailbox**. Enter a primary address, up to twelve comma-separated aliases, a permitted sender and an optional active default group. Use reserved .example addresses only. The sender must be the primary address or one of the aliases. The primary address is the default sender.

## How intake works

- The local simulator routes on the delivery envelope. Primary addresses and aliases share one case-insensitive registry across workspaces. An address can belong to one mailbox only, even when paused.
- The receipt keeps the actual envelope and the canonical mailbox separately. A mismatch between provider evidence and the recorded recipient is held for review. Delivery retries reuse the original job.
- An active default group applies to new requests. When the group is retired during intake, new tickets arrive without a group. A routing rule cannot assign someone outside the selected group.
- The ticket records its receiving mailbox independently of the current group. Changing the default affects future requests only. A reply through another alias of the same mailbox may continue the same thread when sender and references match.

## Recovery

Pause a mailbox to ask the simulator to retry new deliveries. Already accepted inbound jobs retain their route. Change or clear the default group, then resume when ready. Keep the registry, ticket history and envelope evidence. Sender and address ownership stay fixed. Use a new identity for a different set of addresses.

This is a simulated provider. Registering an address does not establish domain ownership or configure live forwarding. Outbound routing is tracked separately in #140.
