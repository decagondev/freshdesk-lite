# Optional service deadlines

## Business calendar

Open **Workflows → Business calendar** as an administrator. Each workspace starts with revision zero and no active calendar. The editor suggests weekday hours in London. Nothing is saved until you preview the week and publish it. Select the enable checkbox to make the calendar available to deadline policies. Scheduled reminders and automatic closure continue to use elapsed hours.

- Choose a named time zone. Set local start and end times for each weekly shift. Add another row for a split shift. Touching shifts are allowed. Overlap is rejected even across Sunday and Monday.
- An earlier end continues into the next day. The editor represents midnight to midnight as a full day. API clients use 00:00 to 24:00 for this. Equal start and end values in API requests are rejected.
- A holiday closes the entire local date and prevents any shift starting that day from carrying into tomorrow. Holiday dates do not repeat automatically. Use up to 70 weekly shifts and 366 unique dates between 2000 and 2099.
- Preview from a chosen date. The seven local dates show actual working minutes and the corresponding UTC ranges. A missing hour counts zero and both occurrences of a repeated hour count. For example, the London shift from midnight to 04:00 lasts three hours on 29 March 2026 and five hours on 25 October 2026.
- Publish creates a new revision and records the actor. Editing a preview requires another preview in the editor. If a colleague publishes first, reload and compare the definitions. To disable, clear the checkbox, preview and publish. To roll back hours, publish the earlier definition as a new revision. Retain old revisions for audit.

### API and evidence

`GET /v1/admin/calendar` returns the current revision, enable flag and definition. Use `?revision=1` for an earlier revision. `POST /v1/admin/calendar/preview` takes a definition and a local `from` date. This preview never publishes or schedules work. Publish with `POST /v1/admin/calendar` and an idempotency key. The revision in this example is the current revision before saving. Monday is day 1 and Sunday is day 7.

```json
{
  "revision": 0,
  "enabled": true,
  "definition": {
    "zone": "Europe/London",
    "shifts": [{ "day": 1, "start": "09:00", "end": "17:00" }],
    "holidays": ["2026-12-28"]
  }
}
```

[Golden examples](../evals/calendar.json) cover gaps, repeated hours, fractional offsets, holidays and the week boundary. [Service checks](../tests/service/calendar.test.ts) verify approval rights, overlap, isolation and replay. [Mobile journey](../tests/journeys/calendar.test.ts) checks preview invalidation and disabling. Time zone rules come from the Node runtime. Rerun the golden cases after a runtime update.
## Service targets

A workspace administrator sets targets in **Workflows → Service targets**. Choose first reply, next reply and resolution in whole working minutes, from 1 to 43,200 each. These are separate targets. An override supplies all three. Try a sample priority and company to see the result before publishing. Enabling requires an active calendar. Other staff can inspect the selected target values for tickets they can read.

| Order | Match | Example |
| --- | --- | --- |
| 1 | Both the ticket company and priority | Urgent requests from the selected company |
| 2 | Ticket company alone | All other priorities for that company |
| 3 | Priority alone | Urgent requests without a matching company rule |
| 4 | Workspace default | Everything else |

Skip disabled rules. Up to 100 overrides can be defined. Duplicate conditions are rejected even when inactive. An absent company skips company matches. An unknown company in a configuration or preview is rejected. Only the company on the ticket participates in the match.

The staff API at `GET /v1/agent/tickets/{id}/targets` returns the reason, ticket version, priority, working minutes and calendar and policy revisions. It omits the wider company directory. A new ticket captures inputs after initial routing. Later customer messages capture the then-current inputs. This records the choice available when starting an interval. It does not reset an unanswered request. Priority edits, company edits and replacement calendars cannot rewrite existing decisions. No selections are added while either switch is off.

`GET /v1/admin/targets` returns the current policy, calendar revision and availability. `POST /v1/admin/targets/preview` accepts a draft policy, `calendar_revision` and a `sample` containing `priority` and nullable `company_id`. Use `POST /v1/admin/targets` with the same draft, calendar revision and an idempotency key, omitting the sample. The draft contains the current revision, an enabled flag, default minutes under `defaults` and a list of `overrides`. Each override has an enabled flag, optional matching dimensions represented by null, and `targets`. Minute keys are `first`, `next` and `resolution`.

For rollback clear the enable checkbox, preview the disabled state and publish. Keep all earlier versions for review. [Policy regression](../tests/service/targets.test.ts) checks precedence, missing companies, workspace boundaries, replay and revision history. The [browser journey](../tests/journeys/targets.test.ts) compares sample results before saving.
## First and subsequent replies

Open a ticket as an authorised agent to see its pending reply and the reply history. Times are shown in UTC. A target starts with the first unanswered public customer message that has an active selection. Once staff have answered in the conversation, future intervals use the next-reply target. A second question before staff answer leaves the original due time, policy, calendar and priority intact.

The end event is the posted public staff message, including a staff-approved proposal. For simulated email, the clock measures posting to the conversation. Provider acceptance and transport latency are separate. A reply exactly at the deadline meets the target. Staff notes, receipts, status changes and extra replies without an open question do not satisfy or create an interval. Phone intake placeholders are excluded.

The calculator uses stored message sequence and timestamps, deduplicates by sequence and can replay up to an injected instant. It sums real time within the selected calendar down to milliseconds. If a sparse calendar cannot fit the target in 1,098 days it returns unavailable. Review calendar coverage instead of assuming a pass. The staff timeline shows status as of the latest fetch. Requesters and service readers do not receive these fields.

Disabling the policy or calendar hides current results. Re-enabling starts a fresh measurement period on new customer activity and retains prior evidence. For a rollback disable either switch and preserve the interval rows and the source ledger. The [labelled timelines](../evals/responses.json), [service replay](../tests/service/responses.test.ts) and [mobile journey](../tests/journeys/responses.test.ts) cover split weeks, repeated messages, edits, duplicates and access changes.
## Resolution cycles and waiting

In **Workflows → Service targets** select the exact waiting statuses that should stop resolution time. Pending applies only to the built-in status. Select custom pending statuses individually. An empty list counts every scheduled working minute. The policy API accepts `pauses` as a unique list of the string `pending` and active waiting status IDs from this workspace.

- A cycle starts on creation under an enabled policy and calendar. It uses the selected resolution minutes, weekly schedule, holidays and pause rules for the entire cycle. A change of priority or policy applies to a future cycle.
- Entering a selected status stops the resolution clock. Changing from one selected status to another adds a labelled interval and preserves the original pause. Resuming spends only the remaining working time. A pause after the due time cannot erase an earlier breach. Reply targets are independent.
- Resolution finishes the cycle. Reopening a resolved request by hand or with a public customer message starts a new cycle using current targets. Closing retains all results. A later customer message on a closed ticket starts a linked ticket with its own first cycle.
- Expand **Resolution history** in staff view to inspect each interval. Counted time, paused working time and time outside scheduled hours are disjoint. Their sum is elapsed wall time. The service recomputes the open segment at read time from the pinned calendar. Times are UTC. A paused clock without an earlier breach shows no due date until it resumes.

For example a Friday 16:30 start uses 30 minutes before 17:00. Monday 09:00–09:30 uses another 30. Waiting from 09:30 to 15:00 excludes 330 minutes. A target of eight working hours then needs two hours Monday and five on Tuesday, ending at 14:00. If Monday is a holiday and the same holds occur on Tuesday, the deadline becomes Wednesday 14:00.

The [labelled ledger](../evals/resolution.json), [service checks](../tests/service/resolution.test.ts) and [staff journey](../tests/journeys/resolution.test.ts) verify these rules. Publish an empty pause list to return new cycles to continuous working time. Disable targets to stop measurement entirely. Preserve the source events and earlier policy versions.
## Deadline queues

The inbox shows unfinished deadlines for open and pending tickets. Expand a row for UTC due times, pause start, matched rule, target minutes and revision numbers. Open the ticket for the reply and resolution histories. Refresh to update the clock. Save the **Deadline** filter as a personal view to apply it to the current time on each visit.

| Filter | Match |
| --- | --- |
| Due within 60 minutes | A deadline from now through the next 60 elapsed minutes, inclusive |
| Overdue | A due instant strictly earlier than the snapshot time |
| Paused | A resolution hold, including one started after a breach |
| Due later | An upcoming deadline more than 60 elapsed minutes away |
| Check calendar | An active interval with no due time in the calculation horizon |

A ticket can have a paused resolution and an upcoming reply. It qualifies for both filters, once per list. The usual queue, team, owner and search filters still apply. The download uses the same filter and access rules and keeps its existing minimal columns. Disabling targets or the calendar removes indicators and the selector. A saved deadline view then returns a warning and no results. Use Reset to return to the usual inbox. Remove the deadline condition and save a new view if needed. The [service test](../tests/service/deadlines.test.ts) checks visibility and counts. The [browser journey](../tests/journeys/deadlines.test.ts) compares two local time zones.
## Warn the group lead

In **Service targets → Group lead alerts**, choose 1–1,440 elapsed minutes before the due instant and save. Alerts start off. They use the same scheduled worker as waiting rules. Run `npm.cmd run scheduled -- north` on local staging and repeat to drain a backlog. Each pass cancels up to 100 obsolete jobs, plans up to 50 and runs up to 25 due actions. The warning window can fall outside working hours. A late worker skips an expired warning and escalates from the due instant.

**My alerts → Group deadlines** shows the latest 50 current notices for the selected lead. Follow the ticket number to review the conversation. The worker chooses the first active lead by member ID with access to the current group and ticket. Without one, delivery waits until a later pass finds a lead. There is no external delivery. The worker checks access, ticket version, alert settings and deadline again before recording a notice. Replies, roster changes, ownership changes and pauses can invalidate jobs. A new due instant or new interval permits a new warning and escalation. Replanning the same deadline cannot repeat either notice.

To roll back, clear **Enable deadline alerts** and save. Active notices disappear immediately. Run the worker to retire pending actions. Ticket history, accepted notices and the action audit remain available to operators in the database. [Worker tests](../tests/service/warnings.test.ts) cover simultaneous planning and delivery, cancellation and access. The [mobile journey](../tests/journeys/warnings.test.ts) opens an alerted ticket.
## Qualify the clocks before enabling alerts

1. Run `npm.cmd run eval:clocks`. This offline replay needs no workspace, worker or provider. It compares the calculator with hand-labelled [replies](../evals/responses.json) and [resolution cycles](../evals/resolution.json). The fixture desk works 09:00–17:00 London weekdays with first, next and resolution targets of 120, 60 and 480 minutes. At 16:30 on Friday, 30 working minutes remain. A first reply is due at 10:30 Monday. A Monday holiday moves it to Tuesday.
2. Require seven timelines, `delivery: false` and zero differences. Each mismatch reports the case, field, expected value and calculated value. A mismatch fails the command and the normal evaluation suite. Check calendar, policy revision, time zone and event order before changing the calculation or labels. Leave alerts off while investigating. This qualifies the fixture policy only.
3. Run `node --env-file=.local/staging.env --test tests/service/clock-recovery.test.ts` after local staging. The drill changes the policy, aligns 26 first-reply deadlines, crosses the planner and worker batch limits and simulates worker loss before and after acceptance. It expects 52 unique effects after lease expiry. This is a recovery check, not a throughput guarantee.
4. In **Service targets**, keep **Enable deadline alerts** clear while reviewing actual inbox times on synthetic tickets. Enable the alert rule separately after review.

### Stop and recover

For an immediate stop, an administrator selects **End this measurement period → Stop clocks and alerts**. The command checks the two displayed revisions and commits disabled revisions together. Reload if another administrator changed either one. Active clocks and notices disappear, even for jobs already leased but awaiting acceptance. The calendar, historical rows, audit trail, unrelated scheduled actions and ticket conversations remain. Run the worker to clear obsolete jobs. To restart, review and publish the policy again, then enable alerts separately. Only new qualifying activity enters the new measurement period. The [mobile stop drill](../tests/journeys/stop-clocks.test.ts) verifies both switches after reload.
