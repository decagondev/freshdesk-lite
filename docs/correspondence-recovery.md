# W7 correspondence recovery

Run `npm.cmd run stage` and `npm.cmd run pilot:w7` locally. This drill requires the Compose database and a loopback application. It uses a disposable schema, an isolated restore database and two private temporary object directories. The default service regression repeats the exchange and interruption with synthetic in-memory files. The full drill adds the database restore, independent file copy, HTTP load and redacted report in `.local/w7-results.json`.

## Rehearsal

1. Create a team, restricted staff member and read-only service client. Receive a portal document and add a private file and public reply. Transfer the ticket out of the team after a staff download was granted and an alert queued. Verify loss of access to the ticket, the grant and service file.
2. Receive a multipart request at an alias. Verify the attachment in the scoped conversation. Review an outgoing file and copy address, queue the reply and start a delayed reminder. Lose acknowledgements after a simulated mail acceptance and a signed change receipt. Pause mail, subscriptions, scheduled actions and document access. Confirm that no pending effect advances.
3. Check requester, restricted staff, administrator, other workspace and reader access. Add synthetic tickets to reach 10,000. Use ten concurrent HTTP readers split equally between admin and restricted staff. Assert counts of 10,000 and one respectively and validate conversation content. For each route take 100 timings, including JSON parsing. Require p95 below 1,000 ms.
4. Keep dispatch stopped. Dump only the synthetic schema, capture four objects by manifest ID and restore into a new empty database and directory. Compare all table counts and sorted row fingerprints. Verify file length and SHA-256 on both sides. Check migration readiness before starting the restored service.
5. Clear staged sessions, challenges and document grants. Rotate the synthetic reader, confirm revoked access stays disabled and repeat the role checks. Reconcile the uncertain change using its independent receipt. Retry mail only under the original provider key and payload inside the deduplication window. Resume workers and verify the withheld alert, one reminder, two recipient copies and one receipt per change. Repeat access checks and HTTP timings.
6. Dispose of the test database and synthetic file directories. Keep the original staging data untouched. Repeat the configured desk rehearsal with `npm.cmd run pilot:w6` and the full regression suite.

## Local results, 14 December 2026

Windows, Node 24.14.1, PostgreSQL 17.12 and Ryzen 7 3700X. The first queue p95 was 2,510 ms. BUG-039 eliminated repeated policy evaluation for identical assignments. The corrected drill restored 79 table fingerprints and four files in 2,413 ms. Both simulated messages contained the approved file. Nine signed changes, one reminder and one suppressed notification reconciled. The configured two-desk rerun separately preserved four answers and eight simulated deliveries.

| HTTP p95 | Inbox | Conversation |
| --- | --- | --- |
| Before restore | 147 ms | 89 ms |
| After recovery | 103 ms | 67 ms |

Check more diverse team assignments before a live pilot. This fixture has many identical unassigned records. The simulated provider ledgers are included in the snapshot. A live receiver can be ahead of a backup and must be reconciled independently. Never infer acceptance from a missing local row.

## Stop and recover

On a mismatch keep dispatch paused, retain the source and compare manifests and provider IDs. Disable readers and links until permissions are verified. Treat expired or ambiguous provider keys as manual review. Roll back the application only against a compatible schema. Do not resume old and restored workers together. All live mailbox, identity, integration and human review gates remain open.
