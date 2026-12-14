# Local integration API

All examples use synthetic data on loopback. External provider activation remains separate.

## Service identities

In **Connectors → Service identities**, issue a named client and choose a specific team or explicitly select the whole workspace. Grant only the required permissions. Set a lifetime from 1 to 90 days. Read, note and reply are independent. A reply permission alone cannot send a message. To change scope, issue a replacement and revoke the original.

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
