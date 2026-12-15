# Feedback and reporting

## Invite a requester to rate a resolution

Surveys start off. As an administrator, open **Workflows → Resolution surveys**. Select **Offer resolution surveys**, choose 1–30 days and save. The default is seven days. An invitation lasts that many 24-hour periods. Changing the duration affects future invitations only.

- Each new transition to Resolved creates at most one invitation for an active requester with a portal account. Channel-only identities do not get invitations. Enabling surveys does not backfill past resolutions.
- Sign in as the requester and open the resolved conversation from **My requests**. Choose a rating from 1 (very dissatisfied) to 5 (very satisfied). A comment of up to 1,000 characters is optional. Submit once or skip the form. Reply separately to ask for more help.
- A closed request can still be rated before expiry. Reopening retires the invitation and invalidates any submitted result for that resolution. A later resolution starts afresh. Past rows stay available as evidence.
- Clear **Offer resolution surveys** and save to stop invitations. This retires unanswered invitations, including when the feature is later re-enabled. Existing answers stay recorded. To resume, turn the switch back on.

### Access and evidence

There is no public survey link or outbound message. The authenticated requester reads `GET /v1/me/tickets/:id/survey`, which returns a pending invitation ID and expiry or a null invitation. Submit `score` and optionally `comment` to `POST /v1/me/surveys/:id` with an idempotency key. A repeat of the same answer returns the same acknowledgement. A different answer conflicts. An expired or retired invitation cannot receive a new answer. Sign-in, ownership and workspace checks apply. Comments are excluded from the conversation, audit events and acknowledgement.

The [service tests](../tests/service/surveys.test.ts) exercise expiry, simultaneous submissions, reopening, permission checks and disabling. The [mobile journey](../tests/journeys/surveys.test.ts) covers opt-in and rating a request.
## Review responses

Open **Feedback** as an administrator or scoped lead. Choose **Current team** or view all permitted teams. The count shows ratings of 4 or 5 over all valid answers. It excludes pending, expired without response and invalidated invitations. A request reopened after feedback keeps its earlier rating marked **Reopened · excluded** in history. The newest 25 responses appear first. Older pages use the answer time and a unique reference to keep ties stable.

Administrators can review all workspace teams, including **No group**. A scoped lead needs both current ticket visibility and lead membership in the active group. The outside-groups exception grants no additional feedback access. Results follow the ticket's current group. Moving a ticket can move the rating and comment to another supervisor. Reload after changes. An old page reference loses access along with the ticket. Previously displayed content cannot be recalled.

The dedicated `GET /v1/agent/feedback` endpoint accepts an optional `team` (group ID or `none`) and `after` (the page reference). The team selector uses visible group counts across the full history. The selected team limits the rows and headline. Ordinary agent accounts, requesters and service clients cannot use this endpoint. Comments stay out of ordinary ticket and change feeds. Restore the previous build to withdraw the supervisor view while preserving answers. Turning surveys off stops collection but keeps historical review available.

[Permission and paging tests](../tests/service/survey-results.test.ts) compare access before and after reassignment and replay 26 answers with identical timestamps. The [mobile review](../tests/journeys/feedback.test.ts) checks the filter, safe text display, exclusion label and ticket link.
## Workload reports

Open **Reports** as an administrator and select **Enable reporting**. This read-only view starts off in each workspace. Administrators see the workspace and scoped leads see their currently permitted tickets. Choose the first and last local dates and an explicit time zone. The default is the last 30 UTC dates, including today. Dates are inclusive and the period can span up to 93 days.

| Column | Count |
| --- | --- |
| New | Distinct requests created in the period, including those already resolved or closed |
| Active | Requests from that intake still open or pending when the report runs |
| Unassigned | Active requests without an individual owner, including those assigned only to a group |

The daily table groups the same intake by local creation date, including empty dates. A change of clocks can create a 23-hour or 25-hour day. The active count omits older backlog outside the period. Rows use the current team, owner and type. Reassignment moves the request between groups without changing total intake. Duplicate change events never add tickets.

Select a row to narrow the report and select **Clear** to remove a filter. Share the resulting URL to reproduce the dates, time zone and filters. Every request rechecks current access. The URL carries no grant. Where a field is needed, use one visible, active, filterable single-choice field labelled **Product** on the current type. Its stable field ID and option key distinguish products across types. Missing, hidden, inactive or retired choices count as **No current product**. An old filter for a retired field returns zero matches.

Select **Disable reporting** to withdraw the view without deleting evidence or turning off ticket work. The [labelled ledger](../evals/workload.json) and [service tests](../tests/service/workload.test.ts) cover the New York spring clock change, transfer replay and retirement. The [mobile journey](../tests/journeys/workload.test.ts) reuses the same link after a permission change.
## Read service outcomes

The outcomes panel uses the same permitted intake, date boundaries and filters as the workload tables. Subsequent activity can fall outside the intake dates. Results describe the tickets at report time. Empty averages are unavailable. Counts beside a measure identify its denominator.

| Measure | Included | Excluded or separated |
| --- | --- | --- |
| First reply | Mean elapsed minutes from the first public requester message to the first later public staff answer | Unanswered requests are separate. Phone and missing requester messages are ineligible. Private notes and automated receipts never answer a request. |
| Resolution | Mean elapsed minutes from creation to resolution for requests never reopened | Reopened and unresolved tickets have separate counts. Elapsed minutes include holds and closed hours. |
| Satisfaction | Scores 4 or 5 divided by valid answers | Missing answers and tickets without a current invitation are separate. Reopening invalidates the previous invitation. |
| Working targets | Completed intervals with a deadline. A finish at or before the due instant meets the target. Each interval contributes its counted working minutes to the average. | Open intervals and missing deadlines are excluded. Each resolution cycle counts separately. Disabled calendars or targets make these measures unavailable. |

The [four-ticket example](../evals/service-outcomes.json) starts at 09:00 on a working Monday. First public replies take 30, 150 and 60 minutes, averaging 80. One request is unanswered. The two never-reopened resolutions take 180 and 540 elapsed minutes, averaging 360. Subtract the first ticket's 60-minute hold and the second ticket's 60 closed minutes. Include the 120 minutes in the reopened ticket's completed cycle. The three cycles average 240 working minutes and two met their targets. Two more cycles are unfinished, one newly reopened. One valid rating of 5 counts. The earlier rating of 2 was invalidated and one invitation has no response.

The [service test](../tests/service/outcomes.test.ts) checks the figures and the two unfinished cycles. The [browser test](../tests/journeys/outcomes.test.ts) checks what remains after clocks stop. To withdraw all measures, disable reporting. This leaves collection settings unchanged.
## Export the current view

In **Reports**, open **Download aggregate CSV**. Each link downloads up to 25 rows. The first page starts with **All requests**, including overall outcomes. The other rows break down the same requests by date, product, team and type. Select one dimension when adding counts to avoid counting the same cases repeatedly. The duration columns use minutes. Empty averages mean no qualifying sample. The targets flag distinguishes disabled clocks from zero completions.

The CSV quotes cells, escapes quotes, replaces tabs and line breaks and prefixes formula-like labels with an apostrophe. Downloads exclude ticket identifiers, personal fields, message bodies and raw survey comments. Group names and configured labels appear as written, so use non-personal names. Downloaded copies cannot be recalled. A page stays valid only while the underlying result and filters still match its revision. Refresh and restart after a conflict.

### Service access

Issue a client in **Service identities** with **Read aggregate reports**. Select a group or the whole workspace. Existing read-only clients need a separate grant through a newly issued identity. A reports-only client cannot read raw tickets. Use the [local service authentication procedure](integration.md) and `GET /v1/service/north/reports?from=2026-12-01&to=2026-12-31&zone=UTC`. Use optional `team`, `type` and `product` filters from the dashboard URL. The JSON response includes the period, rows, measures, revision, page and total pages. Pass `page=2` and the returned `revision` alongside the same filters. Use the same revision for every page. The service returns typed JSON fields. Use the protected CSV download for spreadsheets.

Each request verifies the grant, workspace, active team and reporting switch again. A changed result returns a conflict. Revoke the client to stop just that integration or disable reporting to stop all downloads and reports. Preserve the additive schema when rolling back the application. [Service checks](../tests/service/report-export.test.ts) cover scope, label escaping, page changes and revocation. The [browser check](../tests/journeys/report-export.test.ts) opens an actual download and compares its figures.
