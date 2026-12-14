# W6 configurable desk rehearsal

The two desks in [the fixture](../evals/configured-desks.json) share the same application. Each uses a fresh workspace in a disposable schema. There are no customer records or external delivery adapters in this exercise.

## Repeat the checks

On the Windows staging checkout run `npm.cmd run stage` and `npm.cmd run pilot:w6` with Chromium installed. Leave the database URL to the staging file. The drill checks the loopback Compose endpoint and the generated schema name, restores a custom-format dump into a new empty database, compares per-table counts and fingerprints and removes only the generated database. The local result is written to `.local/w6-results.json`. The two browser journeys also run in `npm.cmd run check` without the separate restore and timing pass.

| Scenario | Requester | Agent | Administrator |
| --- | --- | --- | --- |
| Product support | Select Display on a narrow screen | Claim from the selected group and type | Publish a single-choice field and team |
| Incident | Enter severity zero | Retain zero and choose No for Reviewed | Publish a number from zero to four |
| Staff-only and required | No staff fields in form or history | Missing review blocks resolution. False counts as answered | Require Reviewed before resolution |
| Hidden and retired | Exclude both at entry and on read | Hidden values stay out of the editor. Retired answers remain in history | Retire the form after returning to simple intake |
| Reopen | Reply to a resolution | See the reopened case with the same answers | Verify the receipt, assignment, resolution and reply audiences |
| Other workspace | Own requests only | No access to the other ticket | Configure a separate set of IDs |

[Value boundaries](../evals/fields.json) are tested in the service suite. [Customer recipients](../evals/customer-notifications.json) cover nine actions, including a native email reply, private note and suppression. The journey checks four accepted local deliveries per desk and no additional jobs after rollback.

## Local evidence on 14 December 2026

The run used Windows 10.0.26300, Ryzen 7 3700X, Node 24.14.1, PostgreSQL 17.12 in Docker and Chromium 160.0.8195.19. The two-desk restore took 1,817 ms. All 64 table fingerprints matched, including the four answers and eight local receipts. The restored database discarded sessions before checking both ticket histories and an empty dispatch queue.

Each pass used ten concurrent signed-in readers and 10,000 tickets in the measured workspace. Each reader alternated ten inbox and ten timeline requests. Each route therefore had 100 measurements. The configured inbox used the product type filter. The simple inbox read the same records without that filter after retiring the type. The original [W1 measurements](portal-pilot.md) are context for the one-second p95 limit. The runs use different data and cache conditions.

| Pass | Inbox p95 | Inbox max | Timeline p95 | Timeline max |
| --- | ---: | ---: | ---: | ---: |
| W1 reference | 122 ms | 141 ms | 42 ms | 50 ms |
| W6 configured | 108 ms | 121 ms | 83 ms | 102 ms |
| W6 defaults restored | 38 ms | 57 ms | 38 ms | 47 ms |

## Recovery

Pause simulated sending before a rollback. Turn off customer updates and staff alerts, select the simple default and retire the configured types. Retire a group only after reviewing its active assignments. This returns active work to the unassigned queue. Keep all revisions, change events and receipts. Recheck the original request and answer history, compare recipient counts and confirm that no deliveries were replayed. This establishes local behaviour only. The separate live verification issues stay open.
## Dependent choices

In Workflows, add single-choice fields to one request type. Publish the parent before adding its children. Choose **Depends on** and map each child key to a parent key. Three levels are supported. The position controls display order independently of these relationships.

| Field | Depends on | Example line |
| --- | --- | --- |
| Product | Independent | `desk = Desktop` |
| Module | Product | `desk/editor = Editor` |
| Area | Module | `editor/print = Printing` |

Keep keys unique within a field. Rename labels without changing keys. Public choices can depend only on public parents. A required child applies when its parent has a selected branch with available choices. Make the parent required too if a path is mandatory.

Changing a parent clears incompatible answers under it and records each removal at the same ticket version. An explicitly mismatched pair fails the entire save. Review refreshed choices when a form changes while it is open.

To stop offering an option, prefix the line with `!`, for example `!editor/print = Printing`. Retire children first. Keep at least one available choice or retire the whole field. Existing keys remain attached to their original branch and recorded answers remain in history. To restore a branch, reactivate the parent first and remove the prefix from each choice in turn. Keep the form revisions and answer history on rollback.
## Filtering the queue

In Workflows, enable **Allow inbox filtering** on a choice, date, number or checkbox field. Free text stays out of the filter list. In the inbox choose the field and one matching value. Apply or save a personal view. The request type must agree with the field. An earlier form’s answers stay in history when a ticket changes type.

The page, badges and download apply current visibility. Zero and No are explicit answers. Unknown fields, missing values, retired choices and withdrawn approval produce an empty result and a warning. Choose another field or reset the filters to continue. To roll back, remove approval and publish. Keep the saved views and historical answers.
