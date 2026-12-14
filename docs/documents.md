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
