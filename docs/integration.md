# Local integration API

All examples use synthetic data on loopback. External provider activation remains separate.

## Service identities

In **Connectors → Service identities**, issue a named client and choose a specific team or explicitly select the whole workspace. Grant only the required permissions. Set a lifetime from 1 to 90 days. Read, note, reply and [aggregate reports](feedback.md#service-access) are independent. A reply permission alone cannot send a message. To change scope, issue a replacement and revoke the original.

Copy the new value directly to the intended local test client and dismiss the display. Avoid pasting it in tickets, logs, screenshots or source files. The value is shown once on issue or rotation. If the response was lost, reload the list and rotate. A replay returns the existing management receipt without the value. Rotation invalidates the previous value immediately. Revocation removes the stored digest and is permanent. A retired group disables access. Usage shows the count and time of successful requests.

The administrator interface uses `GET /v1/admin/clients` and idempotent `POST /v1/admin/clients`. Management needs a live administrator session. The service uses a Bearer authorization header on `/v1/service/{workspace}/`. Access checks require the current workspace, unexpired credential, active group and requested permission. Use `GET access/read`, `GET access/note` or `GET access/reply` to confirm a grant without reading or writing ticket data. Successful checks record usage. Credentials cannot substitute for staff sign-in.

A generated value uses 32 random bytes. Only its SHA-256 digest is persisted. Lists omit the digest. Command receipts contain the identity and revision. Audit entries use the administrator and client IDs, and diagnostics use route templates. The [service checks](../tests/service/clients.test.ts) cover concurrent issuance, replay, retirement and isolation. The [browser journey](../tests/journeys/clients.test.ts) exercises the one-time display without capturing it in a gallery.

For rollback revoke the client, confirm that its access check is refused and preserve audit records. Disable service routes and stop local callers before removing integration code. Never restore old credentials as a way to re-enable a client.
## Read a workspace

Use `GET` under `/v1/service/{workspace}/` with the `read` permission. A collection returns `{items, next}` in ascending ID order. Pass `?limit=25&after={next}` to continue, omitting `after` on the first request. All lists accept 1–50 items and default to 25. A null `next` ends that scan. Append `/{id}` to any of these collections to retrieve the current record directly.

| Path | Returned data | Team access |
| --- | --- | --- |
| `tickets` | Number, subject, priority, status, channel, dates, version and routing references | Current team only |
| `contacts` | Display name, company reference and version | Workspace clients only |
| `companies` | Name and version | Workspace clients only |
| `users` | Active members with names and roles | Workspace clients only |
| `groups` | Active team name and version | Own team |
| `fields` | Active public field definitions on active forms, with current choices | Shared |
| `articles` | Published revision, title, body, category and folder | Shared |

`GET tickets/{id}/conversations` uses the same list shape with a message sequence cursor. It returns public messages, including eligible document references. Gaps are normal. Private notes and their files are excluded even for workspace clients. `GET files/{id}` streams the verified document as a binary attachment. Every download checks the current ticket, message and file policy. Store references and fetch on demand. Keep bytes out of logs and caches.

### Reliable initial sync and resume

1. Begin with `GET changes?after=0` for the baseline and subsequent changes. Collection scans on their own can miss newly inserted lower IDs. A poll returns `{items, after, more}`. Each item contains `kind`, `id`, `action`, `change_id`, `cursor` and `recorded_at`.
2. Apply items in cursor order. For `refresh` read `{kind}/{id}` and replace the cached record. For tickets also refresh the public conversation and discard stale document references. For `remove` or a 404 discard the record and its dependent references. A team transfer removes the old team's copy. A later refresh can restore access.
3. Save the returned `after` string only once the page is applied. Repeat with that value while `more` is true, even for a page with no matching items. Otherwise wait before polling again. On interrupted reads replay the last saved checkpoint. Deduplicate by `change_id` within this stream. Use a separate checkpoint per workspace and client. Start fresh on a change of scope or after a restore.
4. A 400 indicates invalid pagination. On 401 or 403 stop, quarantine local copies and review permissions. Denied reads do not establish deletion. On temporary errors preserve the checkpoint and retry with backoff.

Writers record references in the original transaction. A poll assigns positions to up to 1,000 committed changes under a per-workspace lock. A later commit with a smaller change ID still receives a later cursor. Neither the timestamp nor the change ID is a checkpoint. A refresh reads current state, so this is a sync feed and cannot reconstruct historical text. The local feed retains its history. Decide retention and reset rules before live use.

[Service tests](../tests/service/integration-reads.test.ts) exercise concurrent commits, removal and bounded pages. A [portal journey](../tests/journeys/integration.test.ts) reads changes over local HTTP. To roll back, stop readers, revoke the affected identities and disable the read routes. Preserve the additive feed and triggers so a replacement reader can rebuild.
## Private notes and reviewed replies

A client can write without a browser session. Use `POST` under `/v1/service/{workspace}/` with JSON `{"body":"Synthetic update"}`, an `If-Match` header containing the quoted current ticket version (for example `"3"`), and a unique `Idempotency-Key` of up to 128 letters, digits or `_.:-` characters. Supply 1–10,000 characters after trimming. A write-only client needs the ticket ID and version from its workflow.

| Endpoint | Permission | Effect |
| --- | --- | --- |
| `tickets/{id}/notes` | note | 201. Adds a private message and advances the version. The receipt includes the message ID. A non-login author identifies the integration. |
| `tickets/{id}/proposals` | reply | 202. Records a proposal ID and a pending receipt. The ticket, public conversation and delivery queue stay unchanged. |
| `GET tickets/{id}/proposals/{proposal}` | reply | The submitting client can look up pending, approved, declined or stale state and the resulting message ID. Approval confirms posting or queuing. Check the delivery history separately. |

There is no direct public send operation for a client. Only portal and simulated email proposals to the original requester are supported. Copies, quotations and attachments require the native staff workflow. Closed tickets are read-only.

Open the ticket in the agent inbox. Under **Integration proposals**, expand a proposal to read the entire message and inspect the destination and sender. Use **Approve public reply** or **Decline proposal**. The first ten current proposals appear in arrival order. Refresh to see new ones. Review expires after 24 hours, rotation or a ticket change. Approval rechecks the staff and client grants, ticket, version, exact text, channel, original requester, address and mailbox identity. Posting goes through the usual message and mail commands. Only the approving staff member authors the public reply. Declining clears the draft. Decided records retain references and the audience for audit. Stale drafts are hidden but retained locally pending a retention policy.

On a lost response, retry with the same key, version, path and text. The original result is returned, including the original pending receipt even after review. Check its current state with GET. A changed command on the same key conflicts (409). A missing version requires a precondition (428). On 412 read the updated ticket and start again with a new key. A denied or moved ticket cannot return a receipt.

[Service checks](../tests/service/integration-writes.test.ts) cover conflicting retries, revoked permissions, stale destinations and one simulated delivery. A [mobile review](../tests/journeys/proposals.test.ts) checks portal visibility and unsent staff text. To roll back, stop submissions, revoke clients and disable review. Inspect the outbox for previously approved work before resuming dispatch. Revocation does not recall an approved message.
## Signed change subscriptions

Open **Connectors → Change subscriptions** as an administrator. Select an active service reader, a record type and either local receiver. A team reader can subscribe to its ticket and group references plus shared fields and articles. Directory changes require workspace scope. The subscription is separate from the original ticket-created connector. A new subscription starts at the beginning of accessible feed history. Run `npm.cmd run connectors` and refresh delivery history. Each run processes at most 50 iterations. Repeat while pages or due attempts remain.

Use `GET /v1/admin/subscriptions` for readers, subscriptions and the latest 100 attempts with review items first. `POST` to the same endpoint with an idempotency key and one of these JSON actions.

| Action | Other properties | Behaviour |
| --- | --- | --- |
| subscribe | client_id, destination, kind | Start one feed per reader, destination and record type. |
| pause, resume | id, version | Hold or continue scanning and dispatch. Events during the pause remain in the feed. |
| rotate | id, version | Increment the signing key version for future attempts, including replays. Client access credentials rotate separately. |
| remove | id, version | Retire the subscription and cancel waiting deliveries. Revoking the reader also removes subscriptions. |
| reconcile | id, version, event_id | Look for a local acknowledgement. Mark delivered if found, otherwise requeue. |
| replay | id, version, event_id | Requeue a delivered or review item under the original event ID. |

### Receiver contract

The local simulator uses an envelope with `body` (exact UTF-8 JSON string), `signature` (lowercase hexadecimal HMAC-SHA256 of the body) and `key_version`. The sender and receiver share ephemeral local signing material scoped by workspace, subscription, destination and key version. A worker restart rekeys the simulator. No signing material is written to history. Live endpoints and persistent key distribution remain under [#189](https://github.com/decagondev/freshdesk-lite/issues/189).

- Verify the configured route, current key version and signature against the original bytes before parsing. Reject unknown fields or versions. The required body fields are `type` (always `desk.change.v1`), `event_id` and `id` (event and resource UUIDs), `change_id` and `cursor` (decimal strings), `kind`, `action` (refresh or remove) and `recorded_at` (UTC). No message text, subject, address or file content is sent.
- Persist a unique receipt per workspace, subscription and event ID before acknowledging. An identical repeat succeeds without repeating the effect. Reject a changed payload under the same identity. The simulator records one receipt as its effect. Consumers should treat events as prompts to read the current resource, purge on loss of visibility and ignore older cursors for that resource. Retry can reorder deliveries.
- The sender advances its scan checkpoint atomically with queued references, independently of acknowledgements. Use the read API checkpoint to catch up. Do not use a delivery cursor as proof that earlier events arrived.
- After a timeout the worker retries after 30 and 60 seconds. Three failed attempts or a rejection require review. Prefer reconciliation after an uncertain outcome. Removal cannot recall a receipt already accepted. To stop, pause, reconcile uncertain receipts against the receiver, remove subscriptions and preserve both ledgers. Rebuild a new subscription from the feed when necessary.

See [receiver and recovery checks](../tests/service/subscriptions.test.ts) and the [mobile operator journey](../tests/journeys/subscriptions.test.ts).
