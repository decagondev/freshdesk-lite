# Local staging recovery

## W0 objectives

Recover the exact synthetic snapshot with no missing rows in under 60 seconds on the local fixture. Measure from the creation of the empty restore target until successful access checks and readiness. Exclude package installation and archive creation. This objective is for a small controlled fixture. Real recovery point, backup frequency, retention, region and on-call coverage require separate approval.

## Rehearsal

Run `npm run stage` then `npm run recovery` from a full clone with Node 24, Git, tar and Docker Compose. The exercise requires no production data, changes to domain routing or remote tags.

1. Resolve the fixed local tags desk-w0-identity and desk-w0-audit at the merged commits for #12 and #13. Refuse a tag pointing elsewhere. Extract each build with its locked packages under .local/releases. Each uses an isolated app instance on an ephemeral loopback port.
2. Use a newly generated rehearsal database in the staging PostgreSQL container. Deploy identity, migrate additively to audit, then check both build identifiers. Staff visibility is checked using simulated delivery entirely in memory. No worker, external transport or production configuration is supplied.
3. Dump a custom-format archive into memory and restore it in one transaction to a second, initially empty database. Compare every public table by row count and ordered row fingerprint before any changes. Invalidate restored sessions and pending sign-ins. Verify visibility against the original workspace memberships and check readiness.
4. Start the previous release on the migrated restored schema. A rollback passes if the prior identifier and readiness are correct and unauthenticated requests are denied. Keep the added schema for forward compatibility. During a real incident freeze writes while running an older version that lacks newer auditing.
5. Review the redacted .local/recovery.json report. The script cleans up only databases it created. The original staging database stays intact. CI runs the same rehearsal. Treat a mismatch, timeout or visibility failure as a release blocker and keep outbound dispatch disabled.

## Observed evidence · 13 December 2026

On Windows the first drill restored in **748 ms** with **0 missing rows**. Both workspaces showed the same three scoped members before and after restore. The source contained two workspaces, six memberships, three migration rows, four audit events, two sessions and zero pending challenges. Both versions returned readiness and the prior build started on the restored schema.

The W0 exercise stays pinned so it remains reproducible. Rehearse the current schema, attachment recovery, queue reconciliation and suppression before live intake. An archive in memory supplies no long-term backup.
