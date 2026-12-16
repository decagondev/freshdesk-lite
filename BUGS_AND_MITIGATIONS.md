# Bugs and mitigations

Living register. Record every observed defect, including development, CI, flaky tests, pilot failures and production incidents. Keep suspected risks separate from reproduced bugs. Use synthetic data and redacted evidence. Preserve closed entries and link each recurrence.

## Confirmed defects

Add a row at discovery and a detail section for each investigation. Infrastructure warnings are tracked here alongside product defects.

| ID | First seen / build | Severity | Symptom | Owner / issue | State | Containment | Regression evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BUG-001 | 2026-12-13 / 9fff24c | S3 | Runner warned about Node 20 actions | [#53](https://github.com/decagondev/freshdesk-lite/issues/53) | Verified | Move workflow actions to Node 24 releases | [Clean run](https://github.com/decagondev/freshdesk-lite/actions/runs/49168415542) |
| BUG-002 | 2026-12-13 / 9fff24c | S2 | Prototype, planning and CI work missing from board | [#49](https://github.com/decagondev/freshdesk-lite/issues/49) | Fixed | Backfill linked evidence under each epic and require a ticket before edits | Board audit, tests/ticket.test.js and PR check |
| BUG-003 | 2026-12-13 / #12 | S2 | Sign-in delivery limit missing in first local run | [#12](https://github.com/decagondev/freshdesk-lite/issues/12) | Fixed | Register routes after Fastify plugins | tests/service/identity.test.ts |
| BUG-004 | 2026-12-13 / #65 | S3 | Journal focused the entire page on load | [#65](https://github.com/decagondev/freshdesk-lite/issues/65) | Fixed | Move focus only on navigation | tests/journal.spec.js |
| BUG-005 | 2026-12-13 / #65 | S2 | Handover edits rewrote prior next steps | [#65](https://github.com/decagondev/freshdesk-lite/issues/65) | Fixed | Restore original entries from each merge and edit the header only | tests/devlog.test.js |
| BUG-006 | 2026-12-13 / #66 | S3 | Journal filter test assumed every current story was finished | [#66](https://github.com/decagondev/freshdesk-lite/issues/66) | Fixed | Filter the closed baseline and locate controls by accessible role | tests/journal.spec.js |
| BUG-007 | 2026-12-13 / #68 | S3 | Skip to content could reset the selected journal page | [#68](https://github.com/decagondev/freshdesk-lite/issues/68) | Fixed | Focus main without changing the route | tests/journal.spec.js |
| BUG-008 | 2026-12-13 / #76 | S2 | GraphQL quota interrupted the D05 closeout audit | [#76](https://github.com/decagondev/freshdesk-lite/issues/76) | Fixed | Use the REST status field in a shared paginated reader | tests/project.test.js |
| BUG-009 | 2026-12-13 / #18 | S3 | Browser run could stall after successful assertions | [#18](https://github.com/decagondev/freshdesk-lite/issues/18) | Fixed | Close Chromium before the staging server | tests/journeys/intake.test.ts |
| BUG-010 | 2026-12-13 / #19 | S3 | History test used a relative URL without a browser base | [#19](https://github.com/decagondev/freshdesk-lite/issues/19) | Fixed | Use the isolated server’s assigned origin | tests/journeys/history.test.ts and tests/service/portal.test.ts |
| BUG-011 | 2026-12-13 / #20 | S3 | Inbox test waited for a select label including all option text | [#20](https://github.com/decagondev/freshdesk-lite/issues/20) | Fixed | Locate the combo box by its accessible name | tests/journeys/inbox.test.ts |
| BUG-012 | 2026-12-13 / #23 | S3 | Pilot started before two browser downloads completed | [#23](https://github.com/decagondev/freshdesk-lite/issues/23) | Fixed | Preflight all three executables before starting the matrix | npm run pilot and tests/journeys/pilot.test.ts |
| BUG-013 | 2026-12-14 / #28 | S3 | Delivery history check matched guidance and disclosure | [#28](https://github.com/decagondev/freshdesk-lite/issues/28) | Fixed | Select the exact disclosure label | tests/journeys/email.test.ts |
| BUG-014 | 2026-12-14 / #29 | S2 | HTML-only mail was held despite valid text content | [#29](https://github.com/decagondev/freshdesk-lite/issues/29) | Fixed | Extract bounded plain text when no plain part exists | tests/service/mail-review.test.ts |
| BUG-015 | 2026-12-14 / #103 | S3 | Registration paused when a project item appeared late | [#103](https://github.com/decagondev/freshdesk-lite/issues/103) | Fixed | Re-read membership and reconcile by issue number before resuming | npm run board and node planning/verify-post-mvp.js |
| BUG-016 | 2026-12-14 / #103 | S3 | First W6 export referenced later story rows | [#103](https://github.com/decagondev/freshdesk-lite/issues/103) | Fixed | Append post-MVP rows after their prerequisites | tests/post-mvp.test.js |
| BUG-017 | 2026-12-14 / #38 | S2 | Generic actions produced unrelated suggestions | [#38](https://github.com/decagondev/freshdesk-lite/issues/38) | Fixed | Require a subject beyond a generic action and keep activation off | tests/service/evidence.test.ts and tests/service/qualification.test.ts |
| BUG-018 | 2026-12-14 / #185 | S3 | Assignees hidden on project views and missing on parent issues | [#185](https://github.com/decagondev/freshdesk-lite/issues/185) | Fixed | Show Assignees on both views and claim the parent and child together | tests/claim.test.js and tests/ticket.test.js |
| BUG-019 | 2026-12-14 / #43 | S2 | Engineering preview captured the confirmation handler | [#43](https://github.com/decagondev/freshdesk-lite/issues/43) | Fixed | Scope the confirmation selector to the inner review section | tests/journeys/issues.test.ts |
| BUG-020 | 2026-12-14 / #48 | S3 | Missed-call review labelled a required callback time optional | [#48](https://github.com/decagondev/freshdesk-lite/issues/48) | Fixed | Update the label when an event is selected | tests/journeys/voice.test.ts and tests/journeys/calls.test.ts |
| BUG-021 | 2026-12-14 / #119 | S3 | Group journey matched historical and current labels | [#119](https://github.com/decagondev/freshdesk-lite/issues/119) | Fixed | Match the full roster summary | tests/journeys/groups.test.ts |
| BUG-022 | 2026-12-14 / #125 | S3 | GitHub returned 502 during assignment | [#125](https://github.com/decagondev/freshdesk-lite/issues/125) | Fixed | Read back the issue and retry the claim with backoff | Claim and ticket checks on #125 |
| BUG-023 | 2026-12-14 / #129 | S3 | Tag filter journey timed out on the label lookup | [#129](https://github.com/decagondev/freshdesk-lite/issues/129) | Fixed | Use the combobox role and accessible name | tests/journeys/views.test.ts |
| BUG-024 | 2026-12-14 / #130 | S3 | Customer notification fixture failed strict type checking | [#130](https://github.com/decagondev/freshdesk-lite/issues/130) | Fixed | Declare the recipient matrix row type | npm run types and tests/service/customer-notifications.test.ts |
| BUG-025 | 2026-12-14 / #131 | S3 | Alert test tried to transfer the wrong ticket version | [#131](https://github.com/decagondev/freshdesk-lite/issues/131) | Fixed | Use the committed version after reply replay | tests/service/staff-alerts.test.ts |
| BUG-026 | 2026-12-14 / #132 | S3 | Product rehearsal tried to convert a numeric field into a choice | [#132](https://github.com/decagondev/freshdesk-lite/issues/132) | Fixed | Create each field with its final kind | tests/journeys/configured.test.ts and npm run pilot:w6 |
| BUG-027 | 2026-12-14 / #134 | S3 | Draft test expected a disabled response for an inaccessible ticket | [#134](https://github.com/decagondev/freshdesk-lite/issues/134) | Fixed | Check access before reading the draft setting | tests/service/drafts.test.ts and tests/service/visibility.test.ts |
| BUG-028 | 2026-12-14 / #135 | S3 | Completion fixture excluded cleared answers | [#135](https://github.com/decagondev/freshdesk-lite/issues/135) | Fixed | Allow null in the test input | npm run types and tests/service/dependencies.test.ts |
| BUG-029 | 2026-12-14 / #136 | S3 | Machine restart interrupted local services during review | [#136](https://github.com/decagondev/freshdesk-lite/issues/136) | Fixed | Confirm the remote build and recover local databases before resuming | Local readiness, HTTP checks and tests/service/answer-filters.test.ts |
| BUG-030 | 2026-12-14 / #137 | S3 | Bulk preview journey timed out looking for the action selector | [#137](https://github.com/decagondev/freshdesk-lite/issues/137) | Fixed | Locate the combobox by its accessible name | tests/journeys/batch.test.ts |
| BUG-031 | 2026-12-14 / #139 | S3 | A dropped GitHub connection delayed the mailbox claim | [#139](https://github.com/decagondev/freshdesk-lite/issues/139) | Fixed | Read back both cards and retry the claim | Claim and ticket checks on #139 |
| BUG-032 | 2026-12-14 / #139 | S3 | Threading fixture used an unregistered second mailbox | [#139](https://github.com/decagondev/freshdesk-lite/issues/139) | Fixed | Register the second identity in the fixture | tests/service/threading.test.ts |
| BUG-033 | 2026-12-14 / #139 | S2 | Mail controls appeared before they could handle a click | [#139](https://github.com/decagondev/freshdesk-lite/issues/139) | Fixed | Load settings together before rendering and binding the controls | tests/journeys/mail-review.test.ts |
| BUG-034 | 2026-12-14 / #139 | S2 | Historical recovery tried to populate a newer mailbox table | [#139](https://github.com/decagondev/freshdesk-lite/issues/139) | Fixed | Select the original identity seed for the W0 rehearsal | npm run recovery and tests/service/bootstrap.test.ts |
| BUG-035 | 2026-12-14 / #143 | S3 | Slow browser setup exhausted the CI time limit | [#143](https://github.com/decagondev/freshdesk-lite/issues/143) | Fixed | Retry the full suite on a fresh runner | PR #227 quality workflow and pilot |
| BUG-036 | 2026-12-14 / #146 | S3 | Disabled uploads masked the workspace isolation check | [#146](https://github.com/decagondev/freshdesk-lite/issues/146) | Fixed | Enable simulated uploads on both sides of the test | tests/service/screening.test.ts |
| BUG-037 | 2026-12-14 / #147 | S3 | Closed-ticket follow-ups return a different receipt from ordinary replies | [#147](https://github.com/decagondev/freshdesk-lite/issues/147) | Fixed | Look up the first message on the newly linked ticket | tests/service/document-access.test.ts |
| BUG-038 | 2026-12-14 / #154 | S3 | Workflow journey sometimes selected two matches for New status | [#154](https://github.com/decagondev/freshdesk-lite/issues/154) | Fixed | Match the complete control label | tests/journeys/statuses.test.ts |
| BUG-039 | 2026-12-14 / #155 | S2 | Restricted inbox exceeded the one-second p95 limit | [#155](https://github.com/decagondev/freshdesk-lite/issues/155) | Fixed | Evaluate access once per distinct team and owner pair in the request snapshot | tests/service/access.test.ts and npm run pilot:w7 |
| BUG-040 | 2026-12-14 / #157 | S2 | Publishing a target override returned a service error | [#157](https://github.com/decagondev/freshdesk-lite/issues/157) | Fixed | Encode the override list as JSON before writing it | tests/service/targets.test.ts and tests/journeys/targets.test.ts |
| BUG-041 | 2026-12-15 / #164 | S3 | Survey test filename collided with the mail feedback suite | [#164](https://github.com/decagondev/freshdesk-lite/issues/164) | Fixed | Give survey results a separate filename and verify the original suite against main | tests/service/feedback.test.ts and tests/service/survey-results.test.ts |
| BUG-042 | 2026-12-15 / #166 | S3 | Outcome fixture missed the active resolution cycle after reopening | [#166](https://github.com/decagondev/freshdesk-lite/issues/166) | Fixed | Count the original unresolved request and the separate reopened cycle | tests/service/outcomes.test.ts and evals/service-outcomes.json |
| BUG-043 | 2026-12-15 / #170 | S2 | Merged mail reply with only the latest reference was held | [#170](https://github.com/decagondev/freshdesk-lite/issues/170) | Fixed | Accept a subject number connected by the recorded merge after matching mail references | tests/service/merge.test.ts |
| BUG-044 | 2026-12-15 / #172 | S3 | Tracker action types prevented the review handler from compiling | [#172](https://github.com/decagondev/freshdesk-lite/issues/172) | Fixed | Distinguish status commands by their required sequence property | tests/service/tracker-sync.test.ts and npm run types |
| BUG-045 | 2026-12-15 / #174 | S3 | Guide controls duplicated existing browser selectors | [#174](https://github.com/decagondev/freshdesk-lite/issues/174) | Fixed | Use a distinct preview class and an explicit excerpt action. | Conversation, insert, pilot and references browser journeys |
| BUG-046 | 2026-12-15 / #174 | S2 | Hosted verification could not start | [#174](https://github.com/decagondev/freshdesk-lite/issues/174) | Verified | Use the standard hosted runner on the public repository and require a passing check before merge. | PR #258 Quality and the local pilot |
| BUG-047 | 2026-12-15 / #176 | S3 | Classification fixture rejected a successfully created note | [#176](https://github.com/decagondev/freshdesk-lite/issues/176) | Fixed | Check the note creation response against HTTP 201. | tests/service/classify.test.ts |
| BUG-048 | 2026-12-16 / #180 | S2 | Case commands required a build rollback | [#180](https://github.com/decagondev/freshdesk-lite/issues/180) | Fixed | Gate relationship and merge routes separately at startup. | tests/service/optional.test.ts and npm run pilot:w8 |
| BUG-049 | 2026-12-16 / #180 | S3 | Recovery fixture exhausted the sign-in limit | [#180](https://github.com/decagondev/freshdesk-lite/issues/180) | Fixed | Reuse each synthetic identity during fixture setup. | npm run pilot:w8 |
| BUG-050 | 2026-12-16 / #180 | S3 | Rollback check rejected an expired invitation | [#180](https://github.com/decagondev/freshdesk-lite/issues/180) | Fixed | Separate survey cancellation from the unchanged answer history. | npm run pilot:w8 |

### BUG-050 · Rollback check rejected an expired invitation

Switching off surveys must invalidate outstanding invitations. Compare all fields before and after restore. After shutdown allow only the invalidation time of unanswered invitations to change and verify none remain active.


### BUG-049 · Recovery fixture exhausted the sign-in limit

Repeated helper logins exhausted the existing guard and returned HTTP 429 before ten independent sessions could start. Share setup sessions only. Keep separate reader sessions and the original service limits.


### BUG-048 · Case commands required a build rollback

The staff ticket offered both commands unconditionally. Reverting the whole build would also withdraw unrelated work. Check each route independently and keep existing merge history and reply destinations readable with both switches off.


### BUG-047 · Classification fixture rejected a successfully created note

The classification isolation test stopped after inserting its private marker because it expected a read response. The ticket API returns Created. Check the documented result and continue through the abstention and empty answer assertions.


### BUG-046 · Hosted verification could not start

The first Quality run for PR #258 stopped before checkout. The hosting service declined to allocate a runner. The local suite, gallery capture, three-browser pilot and historical recovery drill passed. At the owner’s request, we checked Git history, issue records and workflow logs before making the repository public for standard hosted checks. The project remains private. The public Quality run on e8cabc7 passed through the pilot in 8m26s before merge. No local exception or billing change was needed.


### BUG-045 · Guide controls duplicated existing browser selectors

Opening a ticket added two excerpt previews matching the saved reply preview and duplicated the public mode label inside an insert button. Three existing browser journeys could no longer select one control. Give the excerpt action its own label and scope the preview style separately. Retain the existing journeys unchanged.


### BUG-044 · Tracker action types prevented the review handler from compiling

The first type check found that the two status actions shared an enum and did not narrow to the separate comment input. Branch on the required status sequence before reading the review reference. Both directions and both comment stages now pass type and service checks.


### BUG-043 · Merged mail reply with only the latest reference was held

A synthetic reply retained the duplicate number in its subject but referenced only a new survivor message. The thread check treated the number as unrelated. Verify the stored pair in the same workspace and retain mailbox and author checks. A subject without a valid reference cannot select a destination.


### BUG-042 · Outcome fixture missed the active resolution cycle after reopening

The initial hand count expected one excluded resolution interval. The ledger has two unfinished cycles. The unanswered request is still open and reopening starts a new interval while preserving the completed one. Verify each ticket number and start version before comparing the aggregates.


### BUG-041 · Survey test filename collided with the mail feedback suite

During local development the new test temporarily replaced the existing bounce and complaint tests. The working tree review caught the collision before commit. Restored the mail suite unchanged and included both suites in the same verification run. Check destination filenames before creating new tests.


### BUG-040 · Publishing a target override returned a service error

The dry run accepted a valid policy, but the database driver encoded the top-level override list as a PostgreSQL array. The JSON column rejected the write. Explicit encoding now preserves list order and type. The regression checks publication, replay, use by a new ticket and reloading in the browser.


### BUG-039 · Restricted inbox exceeded the one-second p95 limit

The first ten-reader rehearsal with 10,000 synthetic tickets reached 2,510 ms at p95 for the inbox. The restricted query invoked the same policy for every row. Evaluate each distinct assignment within the workspace once, keeping both nullable IDs in their original positions. The existing policy still determines access for counts, pages and exports. The same rehearsal measured 147 ms before restore and 103 ms after it. Recheck with high assignment diversity before a pilot.


### BUG-038 · Workflow journey sometimes selected two matches for New status

The W7 CI journey saw both the status editor and asynchronously loaded waiting guidance. Its substring locator failed when guidance appeared first. Use the exact label and retain publication, retirement, history and reset assertions.


### BUG-037 · Closed-ticket follow-ups return a different receipt from ordinary replies

**Recurrence · #153** · During development TypeScript caught the same receipt assumption in proposal review. Restrict approval to open conversations and require the resulting message ID before committing the review. Verify through the integration write tests and type check.

Type checking caught an assumption that every reply returns a message identifier. A follow-up creates a new ticket and returns its ticket reference. Use the initial message in that case, checking workspace and authorship. Verify the upload appears on the new request.


### BUG-036 · Disabled uploads masked the workspace isolation check

The second workspace correctly refused uploads while disabled, returning a policy conflict before looking up the object. Enable both simulated workspaces to exercise the ownership check. The other workspace and a different owner now both receive the expected missing-object response.


### BUG-035 · Slow browser setup exhausted the CI time limit

The first run for #143 took 7 minutes 58 seconds to install browser dependencies and browsers. The job reached its twelve-minute limit during the journeys and skipped the pilot. Treat cancellation as incomplete evidence. Require a fresh successful run including the pilot before merging. The problem recurred on #146 after 7 minutes 25 seconds of browser setup. Allow 22 minutes for the full job to accommodate setup variance. All quality steps and pass conditions remain in place. The first run with this allowance spent over twenty minutes in the package installation step. A fresh runner passed the unchanged revision in 7m14s. The longer limit accommodates ordinary variation but does not fix package mirror stalls.


### BUG-034 · Historical recovery tried to populate a newer mailbox table

The first CI run stopped because the fixed W0 identity release has no mailbox registry. The recovery harness now explicitly selects the W0 data setup. Current staging still creates the pilot address. The local historical restore matched every table and restored prior visibility before rolling back the build.


### BUG-033 · Mail controls appeared before they could handle a click

An immediate click on Pause sending could submit a form before its handler was installed while the mailbox list was loading. The browser returned to the inbox without pausing. The regression delays the directory response, checks the button is absent, then pauses and verifies the changed state. No real provider was connected.


### BUG-032 · Threading fixture used an unregistered second mailbox

An older regression inserted a provider job directly for a second mailbox. The new registry correctly held the unknown destination. The fixture now registers the synthetic identity using the administrator route. All seventeen expected decisions remain unchanged.


### BUG-031 · A dropped GitHub connection delayed the mailbox claim

**Recurrence · #156** · The GitHub project update interrupted the first calendar claim after both assignments and the epic status had saved. Read back the two cards and retried the claim. Both ownership and In Progress checks passed before editing.

The project read failed before ownership changed. Confirmed both items were still in Todo, retried the claim and verified both assignees and statuses before creating the branch. Related to BUG-022. During the same story the board audit also received a temporary 503. Checked the live assignment and repeated the audit before running local checks. The same 503 recurred on #144 during the issue lookup in CI. Verified assignment and the closing reference, then retried the unchanged revision. All checks passed.


### BUG-030 · Bulk preview journey timed out looking for the action selector

An exact label lookup included option text from the nested select. The journey now matches the Action combobox and verifies changes to selection, closure and assignment while checking that the preview leaves the queue unchanged.


### BUG-029 · Machine restart interrupted local services during review

The review session ended while remote checks continued. The local demo, journal and staging listeners stopped. The test database recovered its existing data and the staging database reported healthy. Verified the exact passing revision before merge and checked all three local pages plus the readiness response on the merged build. No database reset or external send was needed.


### BUG-028 · Completion fixture excluded cleared answers

The new request for resolving a ticket while clearing its required child passed at runtime but failed static checking. The local test helper now allows the explicit clear value supported by the answer contract. Product types are unchanged.


### BUG-027 · Draft test expected a disabled response for an inaccessible ticket

The draft regression expected a feature setting when a second workspace supplied a foreign reference. The new visibility contract consistently returns the same missing response as for an unknown ticket. The test now expects 404 for the foreign request and keeps the disabled assertion for a visible request. No provider call occurs in either case.


### BUG-026 · Product rehearsal tried to convert a numeric field into a choice

Publication correctly rejected the first fixture. Configured the product choice and severity number from the start, typed the collected results and selected the product by its accessible role and name as in BUG-023. Both browser paths and the restore drill then passed.


### BUG-025 · Alert test tried to transfer the wrong ticket version

The transfer fixture expected version five after two customer replies. The duplicate attempts correctly returned the first result and the ticket remained at version four. Updated the transfer expectation and kept both replay assertions.


### BUG-024 · Customer notification fixture failed strict type checking

The matrix collected rows in a nested test helper. Strict type checking could not infer the array shape even though the runtime cases passed. Declared the action, event, recipient list and reply count explicitly.


### BUG-023 · Tag filter journey timed out on the label lookup

The saved-view journey searched for exact text on a label containing the available choices. The control was present. Selecting by its role and accessible name allowed the phone-width bookmark test to complete.


### BUG-022 · GitHub returned 502 during assignment

The assignment request failed repeatedly while issue reads still worked. The story stayed unassigned in Todo. A delayed retry succeeded. Confirmed both the story and parent were assigned and In Progress before starting work.


### BUG-021 · Group journey matched historical and current labels

The browser stopped before the lead could edit a team because both the summary and its first revision contained the same name and availability. Checking the staff count targets the current summary and verifies the roster changes across both sessions.


### BUG-020 · Missed-call review labelled a required callback time optional

Manual call entries may omit a callback time. Selecting a provider event made the input mandatory but left the manual label visible. The browser journey now locates the required label after selection, while the manual journey checks the optional label.


### BUG-019 · Engineering preview captured the confirmation handler

A browser rehearsal found that Confirm did nothing. The ancestor conversation section also matched the selector, so clicking Preview twice could have queued a simulated issue. Scoped the button to the review section. A repeated preview must leave the queue empty and an explicit confirmation must create one link. No external repository was connected.


### BUG-018 · Assignees hidden on project views and missing on parent issues

The Delivery board hid all existing story assignments. The Epics view omitted the same field and eight started or completed epics lacked an owner. Restored both saved fields, kept all filters and assigned the project owner to the eight epics. Preflight and closure now require the correct account on both issues. Keep Todo items unclaimed until selected.


### BUG-017 · Generic actions produced unrelated suggestions

In the first frozen evaluation two requests named an action without identifying an object. A unique lexical match proposed an unrelated article in six of 300 runs. The retrieval guard now declines generic verbs and filler alone. The unchanged set passed the local replay. The failed first result remains part of the release decision. Independent evaluation on unseen cases is required before activation.


### BUG-016 · First W6 export referenced later story rows

The first partial export placed the new rows before the original channel records. The dependency validator rejected it before publication. Reordered the entries after the original prerequisites and covered both release boundaries and the complete exit paths.


### BUG-015 · Registration paused when a project item appeared late

A newly created repository issue did not immediately return its project item. A second add reported an existing card. Resumed from verified issue numbers after fetching project membership. The audit checks every mapped issue and the post-MVP check compares actual parent and blocker numbers to the plan. No duplicate tickets were created.


### BUG-014 · HTML-only mail was held despite valid text content

The simulated cutover exercise exposed missing text from an HTML-only message. Use the plain part when available and convert up to 200,000 HTML characters locally. Skip images, scripts, styles and link destinations. Preserve the text and attachment checks and render as escaped text.


### BUG-013 · Delivery history check matched guidance and disclosure

The first suppression browser check stopped when the next-step guidance also mentioned delivery history. The corrected locator opens the history and verifies the complaint and private-note controls.


### BUG-012 · Pilot started before two browser downloads completed

A preliminary direct test invocation passed Chromium but could not launch Firefox or WebKit while installation was in progress. The pilot command now reports the installation prerequisite up front. CI explicitly installs all engines. The full local matrix passed once the browser files were available.


### BUG-011 · Inbox test waited for a select label including all option text

A wrapped select contributed option text to Playwright’s exact label match. Selecting by role and name verifies the browser’s actual accessible control. Both agent sessions now complete the race.


### BUG-010 · History test used a relative URL without a browser base

The new browser request check stopped with an invalid URL before comparing the customer responses. Both contexts now exercise the same origin, with distinct sessions. The creation receipt also has an explicit public field allowlist.


### BUG-009 · Browser run could stall after successful assertions

The intake journey finished but the runner waited for outstanding browser connections. Register browser teardown first so the test closes all clients before shutting down its isolated service.


### BUG-008 · GraphQL quota interrupted the D05 closeout audit

The post-merge audit failed once during project enumeration. The merged issue itself was already complete. The board, journal and branch check now use a narrow project query. Rechecked #74, all cards and the live feed after the change.


### BUG-007 · Skip to content could reset the selected journal page

Keyboard review found that the skip anchor could replace the gallery route. The handler now moves focus without navigating. The gallery test presses Enter and checks focus and route before opening the viewer.


### BUG-006 · Journal filter test assumed every current story was finished

The initial test could not locate an exact label containing nested option text. It then expected all five W0 cards in Done while four were complete. The regression now selects the named comboboxes and compares a frozen milestone with the source plan.


### BUG-005 · Handover edits rewrote prior next steps

Review of the first site export showed earlier entries with the newest next step. Restored each from its original merge and scoped future handover edits above the first dated entry. The regression checks the historical sequence.


### BUG-004 · Journal focused the entire page on load

The first desktop capture showed a focus outline around the entire home page. Focus now moves to main only on navigation. Controls retain their keyboard focus indicators.


### BUG-003 · Sign-in delivery limit missing in first local run

The synthetic test received 202 instead of 429 on request 31. Route registration preceded installation of the limit hook. The corrected order passes the same regression. No external email was sent.


### BUG-001 · Workflow runtime warning

The [first push](https://github.com/decagondev/freshdesk-lite/actions/runs/49168289274) passed. GitHub reported forcing older checkout and setup actions onto Node 24. The application tests already used Node 24. No user data or service was affected. Updated checkout, setup-node and artifact upload actions to Node 24 versions. [Run 49168415542](https://github.com/decagondev/freshdesk-lite/actions/runs/49168415542) passed with zero job annotations. If a new action fails, restore the last passing workflow and review its runtime requirements.

### BUG-002 · Missing board history

The first two commits included a working lab, research and test infrastructure. The board captured only planned production work, so it showed zero completed work despite passing tests. The original commits remain intact. Ten retrospective issues link the evidence and 19 production stories describe their remaining scope. Future work starts with a native child issue and a board check. A PR check catches branch mismatches and missing issue metadata. The project status check runs locally because the CI identity lacks user project access. Reconcile drift against commits and tests before changing statuses.

Use BUG-051 onward. States are reported, reproduced, contained, fixed, verified and reopened. **S0** covers private disclosure, unintended external sends or data loss. Pause the affected path immediately. **S1** blocks core intake or replies. **S2** has a workaround. **S3** is minor. Assign a responder at triage. For S0 and S1 record scope, timeline and the release decision.

### Investigation template

- ID, first and last affected builds, environment, owner and linked issue
- Minimal steps and synthetic input, expected result, observed result and frequency
- Affected users or records, severity, containment, rollback and recovery check
- Root cause, permanent change and linked PR
- Reproducing test or golden case before fix, passing evidence after fix, reviewer and closure date
- Follow-up monitoring and residual risk

## Known lab limitations

| ID | Current boundary | Mitigation and production story |
| --- | --- | --- |
| L01 | A role selector emulates sign-in. Any local user can select Alex. | Use only synthetic data on loopback. Replace with verified membership in F02. |
| L02 | Process restart discards requests. The lab has one workspace and one agent. | Never use for real intake. Persist and test restore in F01–04. |
| L03 | Refresh and switching tickets can discard unsent text. There is no live sync. | Complete one edit at a time. Test preserved drafts on conflict in I02 and F05. |
| L04 | Offline suggestion and normalised thread examples omit real provider behaviour. | Keep sends and generation disconnected. Qualify M01–06 and A01–04 before enabling. |

## Risks to test

| Risk | Early signal | Prevention and containment | Evidence or target |
| --- | --- | --- | --- |
| Wrong requester or workspace sees a ticket | Mismatched owner in any projection | Deny by default, scope reads and pause affected surfaces on disclosure | F02, P02, two-workspace tests |
| Note appears publicly | Staff-only marker in portal, model input or outbound payload | Separate commands and projections, pause sends and check history | HTTP smoke, T03, A01 |
| Lost concurrent changes | Conflicting assignees or duplicate replies | Version checks, idempotency receipts and explicit reload | Regression tests, T01–02 |
| Wrong mail merge | Conflicting parents, participant or mailbox | Hold uncertain matches, disconnect route and review associations | Thread golden set, M03 |
| Duplicate or looping send | Repeated provider ID or auto-reply burst | Pause outbox, deduplicate and reconcile before retry | M02, M04, M06 |
| Suppressed recipient receives mail | Complaint followed by a new attempt | Recheck suppression at dispatch and stop affected jobs | M05, reordered event tests |
| Unpublished content surfaces | Stale source revision or draft marker | Recheck visibility at read and insert, invalidate suggestions | K01–02, A03 |
| Unsupported AI promises | Missing evidence or unauthorised action | Abstain, require review and disable drafts | Draft set and A04 held-out gate |
| Routing or connector duplication | Repeated rule application or external issue | First-match version record, bounded retries and manual reconciliation | R02, X01–03 |
| Session confusion or messaging after opt-out | Reused conversation or invalid window | Stop channel, reverify identity and enforce dispatch-time policy | C01–05 |
| Failed restore or stalled worker | Missing records or growing queue age | Disable outbound traffic, restore in isolation and reconcile work | F04 and M06 |
