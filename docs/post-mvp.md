# Post-MVP delivery plan

The original release covers 38 product stories in W0–W5. The next three waves add 66 stories under 11 new epics. They use the same [delivery board](https://github.com/users/decagondev/projects/15/views/2) and [issue workflow](../AGENTS.md). The [post-MVP issue list](https://github.com/decagondev/freshdesk-lite/issues?q=is%3Aissue%20label%3Apost-mvp) includes the parent epics. See the [backlog](backlog.md) for individual stories, tests and dependencies.

A **wave** defines a release and its stopping point. An **epic** groups work by outcome. A **slice** connects the smallest useful sequence of stories. A **story** is one reviewable GitHub issue with a concrete user need, acceptance criteria and repeatable verification. For example, W6 contains the customer and teams epic U. Its first story U01 creates a contact without requiring a login.

Run `npm.cmd run board` for the issue and project audit. Run `node planning/verify-post-mvp.js` with the Windows GH session after changing dependencies to compare the native parents and blocking issues with the plan.

## Sequencing and scope

1. Finish the original product waves in order. U01 depends on the remaining terminal stories from assistance, routing, connectors and channels. No original issue depends on a post-MVP issue. Z0 holds genuine external checks separately.
2. Take W6, then W7, then W8. V05 and N07 are the preceding wave exits. Every story within the following wave depends on the exit directly or through a predecessor. End W8 with L08. Keep one implementation story active at a time and give each PR a closing link. Use the acceptance tests on each native issue.
3. Work in local staging with synthetic fixtures. Use simulated delivery, screening and integration providers. Keep optional features off by default. A tested local adapter does not establish production readiness. Record separate external evidence before any activation.
4. Apply the [release procedure](journal.md) at each completed product wave. The static journal counts the MVP and post-MVP separately. Baseline, process, website and live verification issues do not enter either product total.

This is a reusable product roadmap. It excludes data imports, tenant-specific policies or adapters, wholesale vendor API emulation, unbounded file types, external collaborators by email, mass customer announcements and arbitrary scripted automation.

## [W6 · Configurable desk](https://github.com/decagondev/freshdesk-lite/milestone/10) · 18 stories

**Outcome.** Two workspaces handle different request types and queues using the same application. Test one product support form and one severity-based form. Existing workspaces retain the current four lifecycle states and simple form by default.

| Epic and slice | Stories | Observable result |
|---|---|---|
| [Customers and team queues](https://github.com/decagondev/freshdesk-lite/issues/104) · Identity and context | U01–04 | A contact can exist without a login. A deliberate link preserves authorship and authorised staff can find earlier company work. |
| Shared ownership | U05–07 | A lead manages membership, moves a ticket to a group and watches two agents contend for a claim. |
| [Configurable ticket workflows](https://github.com/decagondev/freshdesk-lite/issues/105) · Definitions | G01–03 | An admin publishes a status, type and typed field while earlier answers remain intelligible. |
| Intake and completion | G04–06 | A customer submits the public form. An agent completes staff fields and resolves under the same validation rules. |
| [Views and notifications](https://github.com/decagondev/freshdesk-lite/issues/106) · Find work | V01–02 | An agent saves a tagged queue and can restore it after membership or schema changes. |
| Event audiences and exit | V03–05 | Customer and staff notifications arrive once per eligible event. Reopen and restore both workspaces with history intact. |

**Design.** Keep a contact distinct from the member who can sign in. Scope all joins by workspace. Company links inform agents without expanding a requester's access. Group assignment and individual ownership are independent. Keep the lifecycle transition function authoritative. Map configured statuses onto it and version field definitions. Preserve stable option IDs and index frequently filtered answers. Use one validator for every write path. Save user views as constrained filters, never executable queries.

**Evidence.** Freeze a role and field matrix with public, staff-only, hidden, retired and required fields. Include false and zero as valid answers. Compare expected recipients with outbox records for creation, assignment, reply, resolution, a private note and a repeated event. Repeat the W1 queue measurement with configured fields. Revert to the simple form and verify existing answers and history are readable.

## [W7 · Correspondence and integrations](https://github.com/decagondev/freshdesk-lite/milestone/11) · 23 stories

**Outcome.** Teams can exchange files and correspondence through the right addresses, schedule follow-up and give another application narrowly scoped access.

| Epic and slice | Stories | Observable result |
|---|---|---|
| [Team permissions and bulk work](https://github.com/decagondev/freshdesk-lite/issues/107) · Visibility | H01–02 | A restricted agent loses ticket, file, draft and aggregate access when removed from a team. |
| Classification and batch changes | H03–06 | Dependent fields and indexed filters select a batch. Preview is read-only and retry changes only the intended rows. |
| [Multiple mailboxes and recipients](https://github.com/decagondev/freshdesk-lite/issues/108) · Address and audience | E01–04 | Two addresses receive the same subject. Each reply preserves mailbox identity with explicit CC review. |
| Content and bursts | E05–06 | Public quotations are safe and automatic responses do not form loops. |
| [File exchange](https://github.com/decagondev/freshdesk-lite/issues/109) · Storage and screening | O01–02 | An interrupted upload remains private. A simulated unavailable scanner cannot release a file. |
| Portal and mail exchange | O03–04 | Scoped grants deliver only eligible attachments to the reviewed recipients. |
| [Scheduled work and integration API](https://github.com/decagondev/freshdesk-lite/issues/110) · Timed actions | N01–02 | Waiting reminders and resolved closure survive restarts and cancel on new activity. |
| Client contracts and exit | N03–07 | A scoped reader resumes a feed, writes use separate permissions and approvals, and signed subscriptions recover without duplication. |

**Design.** Apply one access policy before reads, counts, writes, file grants and queued dispatch. Use the same domain commands for individual, bulk and integration changes. Persist a reviewed message audience and mailbox identity separately from the current team. Use a private storage adapter with bounded uploads, integrity verification and quarantine. A durable job records its expected version, due time, effect key, attempts and owner lease. Network adapters act after commit. Review uncertain outcomes before replay.

**Evidence.** Extend the mail golden set with two aliases, changed CC, public versus private history, file-size limits and partial acceptance. Test a worker crash between provider acceptance and local confirmation. Revoke a role while a download and a notification are queued. Replay the client contract suite with equal timestamps and at-least-once events. Pause dispatch, disable credentials, restore the database and object manifest and reconcile the accepted IDs before resuming.

## [W8 · Optional specialist tools](https://github.com/decagondev/freshdesk-lite/milestone/12) · 25 stories

**Outcome.** Administrators can adopt individual extensions and disable them without losing ordinary support functionality. Contractual SLA behaviour is an optional post-MVP capability. Basic reminders remain independent.

| Epic and slice | Stories | Observable result |
|---|---|---|
| [Optional service deadlines](https://github.com/decagondev/freshdesk-lite/issues/111) · Clock calculation | S01–04 | A policy preview explains working hours, overrides, responses, pauses and resolution. |
| Warnings and shadow checks | S05–07 | A lead sees due work. One escalation occurs per qualifying deadline and can be disabled. |
| [Feedback and reporting](https://github.com/decagondev/freshdesk-lite/issues/112) · Feedback | B01–02 | A requester can rate a resolution once, and authorised staff can review the result. |
| Measures and export | B03–05 | Dashboard, download and API agree on filtered volumes, timing and feedback denominators. |
| [Case collaboration and engineering](https://github.com/decagondev/freshdesk-lite/issues/113) · Relationships | J01–03 | Link or review a duplicate. A merge preserves references and cannot expand access. |
| Engineering hand-off | J04–05 | Link an issue through a simulated tracker, reconcile uncertain creates and synchronise only reviewed discussion. |
| [Agent knowledge and productivity](https://github.com/decagondev/freshdesk-lite/issues/114) · Internal guidance | L01–02 | Restricted references support staff without entering public guidance or public drafts. |
| Reviewed assistance | L03–04 | Staff can rate a suggestion and confirm a proposed field change against the current schema. |
| Coordination and exit | L05–08 | Preview a preset, see a temporary editing hint, route by capability and rehearse all feature switches. |

**Design.** Calculate clocks from versioned events, policies and calendars under an injectable time source. Keep reporting as a scoped read model with explicit definitions and time zones. Give every external event an origin and stable ID. Keep internal guidance outside public retrieval. Suggestions, presets and connector comments never acquire authority to send. Presence is advisory and the ticket version still protects changes.

**Evidence.** For a fictional 09:00–17:00 weekday schedule, a Friday 16:30 request with two hours to first reply is due Monday 10:30. If an agent answers Monday 09:30 and pauses until 15:00, eight working hours to resolution expire Tuesday 14:00. Verify private notes, holidays, daylight saving, reopen and invalidated jobs. Reconcile reported metrics against a hand-labelled event ledger. Test every switch alone and in combination. Repeat core ticket intake and recovery with all switches off.

## Delivery controls

Each ticket should include a success path, a permission or failure path, relevant regression coverage and a reversal procedure. Keep fixtures synthetic. Review expected outputs before implementing the behaviour. Record any discovered defect and its reproducer in the [mitigation register](../BUGS_AND_MITIGATIONS.md). Never use a passing mock as evidence for an external service. Re-estimate remaining delivery from measured closure intervals after the first five stories in a new wave.
### W7 estimate after five stories

GitHub completion times on 14 December gave intervals of 17m02s, 15m52s, 4h34m33s, 14m17s and 15m44s from #132 through #137. The third interval included the machine restart. The other four averaged 15m44s, including the board, local checks and CI. At that pace the 43 remaining stories would take about 11h16m of uninterrupted delivery. Allow roughly 13–17 hours with longer integrations, release drills and retries. That allowance is a planning judgement. Further downtime and real-provider verification are outside the estimate. Recheck after five W8 stories.
### W8 estimate after five stories

On 14 December the GitHub completion intervals from #155 through #160 were 25m22s, 23m55s, 23m13s, 21m41s and 20m41s. These include claiming and verification, local testing, PR review and hosted CI. The first includes the W7 release checks. The mean of 22m58s per story projects about 7h40m of continuous delivery for #161–180. Allow roughly 8–10 hours with CI retries, integration drills and release checks. This is elapsed time. Machine downtime and the four separate live gates are excluded.
