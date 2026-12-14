# Private document storage

This local adapter is for synthetic data. It is separate from the existing opt-in screenshot pilot. Storage alone gives nobody permission to download a file. No public static route serves the object directory. The Wave 7 journal contains only source documentation, generated summaries and explicitly captured synthetic screens.

## Operating the store

Run `npm.cmd run stage` to apply migration 046. Use `npm.cmd run objects -- north summary` to see counts for one workspace. Use `npm.cmd run objects -- north cleanup` to remove up to 100 expired, unreferenced reservations in that workspace. Repeat if needed. The same commands accept `south`. These commands never print filenames, file contents or digests.

1. Reserve a generated object identifier in a committed database transaction before transferring bytes. Persist workspace, owner, display name, declared media type, exact length, SHA-256 digest and a one-hour staging expiry. Accept 1 byte through 1 MiB.
2. Complete the reservation using the same owner and workspace. Validate size and digest before writing. Only the two generated UUIDs determine the location below `.local/private-objects`. The display name never becomes a path. Write a temporary file, flush, rename and verify the stored bytes before marking the reservation complete. Retry the same reservation after interruption. A concurrent retry returns one completion and audit event.
3. Completed bytes are for internal checks only. Verify the digest again on reads. A held, incomplete, expired or corrupt upload must never yield a user grant. Screening and message access are separate checks.
4. Attaching to a message must lock the same row and recheck expiry, owner, screening and ticket permission. One object belongs to one message. Once referenced, the upload expiry no longer controls retention. Cleanup locks only expired unattached records, skips busy rows and removes both the partial and published paths. A failed cleanup can retry, including after removal before database commit.

## Recovery and reversal

Stop new reservations and transfers. Pause cleanup. Preserve the manifest and the private directory together. Back up and restore them at the same checkpoint with writers paused, then compare length and digest for every completed object before restoring access. Keep corrupted objects unavailable. Local filesystem permissions depend on the host account and inherited Windows folder access. No production store, retention commitment or live scanner is included.

[Storage checks](../tests/service/objects.test.ts) exercise interrupted completion, two retries, invalid sizes and hashes, workspace and owner boundaries, direct-path denial, expiry and cleanup with a retained message reference.
## Screening policy

In **Documents**, administrators select **Simulated screening**, one or more formats and a byte ceiling up to 1 MiB. The default is off. Choose **Simulate unavailable service** to test quarantine. Each update uses the current revision and is audited. The withheld counts are workspace totals for unexpired objects. They expose no names, owner identities or contents.

- Plain text needs a .txt extension, a text/plain declaration and non-empty UTF-8 without binary control characters.
- PNG and JPEG need matching extensions, media type and decoded format, a single frame and at most four million pixels. The original bytes stay private.
- The local simulator rejects the synthetic marker `SIMULATED-REJECT`. It provides no production screening assurance. Unknown formats, invalid content, an outage or a lower workspace size limit withhold the object. Objects above the hard limit cannot be reserved.

Use authenticated `POST /v1/documents` with name, mime, bytes and digest to reserve. Submit `base64` to `POST /v1/documents/:id/complete` as the same owner. Use a request key at both steps. Repeat an identical key for the original receipt. After recovery use a fresh completion key to request a new check of the same bytes before expiry. A receipt cannot authorise download or override later policy changes.

To roll back set the policy to **Off**, retain the manifest and review [the screening cases](../evals/document-screening.json) and [the policy test](../tests/service/screening.test.ts) before enabling formats again.
## Portal files and private notes

With screening enabled, select up to three files on a request, follow-up, public portal reply or private note. Each is staged independently. One rejected file stops the whole submission. Remove the rejected file or retry after an outage. If the reservation expires, reselect the files. Submitting again with unchanged selections after a lost response reuses request keys.

The message accepts a `documents` array of distinct reserved IDs. One transaction checks the owner, workspace, current type and size policy, expiry, completed screening, integrity and lack of an existing message link. A private attachment cannot be moved onto a public reply. A closed-ticket follow-up attaches to its new request.

Only a current reader of the message can request `POST /v1/documents/:id/grant`. The resulting `GET /v1/documents/:grant` is scoped to that workspace and member for sixty seconds. Every read requires an active session, current group and ticket access or public requester ownership, current policy, eligible object and intact bytes. Use the download buttons for a fresh grant. Files download as attachments, never inline. A local copy already saved cannot be recalled.

Turn the document policy off to stop grants and reads. Preserve linked objects and grant history until expiry. See [access regressions](../tests/service/document-access.test.ts) and [the browser exchange](../tests/journeys/documents.test.ts).
## Simulated email

When documents are enabled this policy takes precedence over the screenshot pilot for incoming mail. Accept up to three named, screened parts. An unsupported part or screening outage holds the whole envelope. An administrator can review the reason and dismiss it. Never infer eligibility from the filename. Each part is reserved against the receiving workspace and receipt before publication. An interrupted transfer leaves a queued receipt for refetch and expiring reservations. An identical event cannot link another copy. A reused message identifier with changed parts is held.

In an email reply, select files and choose **Review recipients** even for one recipient. Review the filenames and sizes with the To and CC lists. Everyone on those lists receives the same files. Editing the message or list requires a new review. Only fresh uploads owned by the agent are eligible. An incoming file, an earlier attachment and a private note cannot be reused by identifier. An API preview accepts `documents` and returns approval bound to the screened file metadata and digests. Submit only the approval with the reply.

Raw incoming and rendered outgoing mail have a 2 MiB ceiling. Preflight counts encoded alternatives, base64 wrapping and 32 KiB reserved for headers and boundaries. Each queued envelope holds references, with bytes loaded and checked again at dispatch. A worker checks sender access and document policy on both sides of that read. A failed eligibility check stops the envelope. The local simulated provider keeps the synthetic MIME receipt for replay. No live transmission is enabled.

For rollback pause inbound routing and dispatch, turn off document access and preserve receipt history and object storage. Reconcile uncertain sends before resuming with a compatible worker. See the [multipart fixture](../evals/mail-files.json) and [mail exchange checks](../tests/service/mail-files.test.ts).
