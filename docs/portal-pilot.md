# W1 portal pilot

## Decision and scope

The rehearsal is for local staging with synthetic accounts and simulated delivery. It gives no permission to invite real customers, share login codes or switch an actual mail route. The operator for this exercise is [decagondev](https://github.com/decagondev) on [#23](https://github.com/decagondev/freshdesk-lite/issues/23). The PR checks provide a repeatable automated review. No independent human review is assumed.

## Repeat the check

Use a full clone and Node 24, Git, tar and Docker Compose. Start with an empty dependency installation. Each journey runs against a freshly migrated schema with two seeded workspaces. The current server listens on an ephemeral loopback port. No staging tickets are altered.

```powershell
npm.cmd ci
npx.cmd --no-install playwright install chromium firefox webkit
npm.cmd run stage
npm.cmd run recovery
npm.cmd run check
npm.cmd run pilot
```

- Confirm all three browser journeys finish. Each signs in a customer, two staff in the same workspace and a third in another workspace. It covers a keyboard validation error and correction, ticket creation, competing claims, handoff, restricted history, a private note, a public response, resolution, reopening, closure and a linked follow-up. Widths include 375 and 390 pixels. Additional Chromium and service cases cover simultaneous claims, interrupted responses, failed writes, duplicate keys and two requesters in one workspace.
- Read `.local/portal-pilot.json` for environment and timing results. CI retains this file as the portal-pilot artifact for 14 days. Use a successful run and verify its revision and timestamp. Measure through HTTP including authentication, query and JSON decoding on loopback. Ten independent agent sessions each alternate ten inbox reads and ten distinct detail reads. Count the first read. Use the 95th sorted duration out of 100 for each endpoint. Require both under 1,000 ms. Each fixture ticket has one short public message. Long histories, remote networks and sustained write traffic need separate measurements.
- Exercise the previous pre-search build from [#84](https://github.com/decagondev/freshdesk-lite/pull/84) with its locked dependencies. Use its readiness and authenticated read paths against the migrated fixture, reject anonymous reads and recheck the same ticket on the current build. The separate [recovery drill](recovery.md) covers W0 archive restore.

## Response

Keep the staging operator on the check until the rehearsal finishes. A failed assertion, non-ready service, sustained 5xx response, private disclosure or duplicate write blocks promotion. Stop accepting new writes, keep external delivery disabled and record the build, failing test, time and correlation ID in the [register](../BUGS_AND_MITIGATIONS.md). Keep customer text out of the evidence. With writes frozen, return to the last compatible build and verify readiness, visibility and a known reference before reopening. Retain the database. A destructive schema downgrade is outside this rehearsal. A real pilot needs an agreed on-call contact and alert destination.
## Retained local report · 13 December 2026

The #23 candidate based on d88c116 passed on Windows 10.0.26300, Ryzen 7 3700X, Node 24.14.1 and PostgreSQL 17.12. The working tree included the pilot, error description and CI changes. See the linked PR for the committed rerun.

| Evidence | Observed |
| --- | --- |
| Browser journeys | 3 of 3 passed on Chromium 160.0.8195.19, Firefox 162.0 and WebKit 27.2 |
| 10,000 tickets, ten readers | Inbox p95 122 ms, max 141 ms. Timeline p95 42 ms, max 50 ms. 100 reads per route |
| Rollback | 83e2f01 passed readiness, rejected anonymous access and returned the expected message. Forward read passed |
| Separate W0 restore | 760 ms, zero missing rows |
| Open gates | No local W1 blocker after BUG-012. External mail, delivery and real pilot readiness remain unverified |
