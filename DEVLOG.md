# Development log

Keep newest entries first. Update at each meaningful merge, decision, incident and release. GitHub owns story status. This log records why the direction changed and how to resume.

## Current handover

- **Stage** · Rehearse W8 recovery and return to the basic desk (see #180 for current verification and status).
- **Next** · Keep the four live checks open until approved mailbox, human review, integration and channel evidence is available.
- **Scope** · Local staging and simulated providers. Live verification stays open pending real evidence.
- **Open decisions** · Pilot owner, hosting region, identity provider, retention and restore targets, test domain control and spend limits. Confirm before live data or external sends.

## 2026-12-16 · [#180](https://github.com/decagondev/freshdesk-lite/issues/180) · Rehearse W8 recovery and return to the basic desk

- Enable case links and duplicate review independently at startup. Rehearse 15 individual configurations with prerequisites and one combined desk. Restore each database in isolation and repeat the full portal journey with extensions off on the combined copy.
- **Verification** · All 16 local recovery runs passed with 10,000 tickets and ten readers each. All 102 tables and the tracker sequence matched. The combined run preserved 27 clock intervals and the labelled report, cancelled four pending alerts and denied one queued tracker create without calling a provider. Restored inbox and timeline p95 were 236 ms and 132 ms. See the linked PR for results.
- For rollback pause dispatch, withdraw the optional settings and restart with case commands off. Keep historical routing, approved merges and saved answers. The rehearsal uses synthetic data and cannot establish live delivery or reverse an external action.
- **Next** · Keep the four live checks open until approved mailbox, human review, integration and channel evidence is available.

## 2026-12-16 · [#179](https://github.com/decagondev/freshdesk-lite/issues/179) · Route classified requests to eligible specialist teams

- Extend first-match creation rules with a public product and optional module, group capability and eligible owner. Explain the initial decision and stop for manual triage if the selected target becomes unavailable.
- **Verification** · Compare the dry run and saved assignment across overlapping rules, removed skills, retired options and replay after manual reassignment. Test workspace boundaries, hidden field redaction and mobile configuration. See the linked PR for results.
- Disable specialist rules to keep ordinary routing. Existing decisions remain unchanged. Group skills are shared and automatic selection favours a lead by stable order without load balancing.
- **Next** · Start #180 for the combined module, rollback and recovery rehearsal.

## 2026-12-16 · [#178](https://github.com/decagondev/freshdesk-lite/issues/178) · Show temporary staff collision hints

- Display colleagues viewing or composing on an accessible ticket. Combine duplicate tabs and expire hints using server time. Keep text out of presence updates and keep ticket version checks independent.
- **Verification** · Use a simulated clock to verify expiry, out-of-order updates and revoked membership. Disconnect and reconnect a staff browser, then drop presence requests and verify a stale send leaves the draft intact. See the linked PR for results.
- Disable the module or restart the local service to clear volatile hints. Brief stale indicators are possible. This single-service simulation does not coordinate a distributed fleet.
- **Next** · Start #179 for routing by classification and team capability.

## 2026-12-16 · [#177](https://github.com/decagondev/freshdesk-lite/issues/177) · Preview team presets before applying ticket changes

- Let leads prepare scoped status, priority, structured field and shared reply actions. Rehearse the transition in a savepoint. Confirm the reviewed changes with a ten-minute expiry and keep the reply editable.
- **Verification** · Exercise missing resolution fields, lead removal, changed templates, cross-workspace access and duplicate application. Check that mail, customer notices, survey invitations and urgent alerts stay empty. Preserve existing mobile reply text. See the linked PR for results.
- Archive a preset or disable the module. Manual corrections use normal ticket rules. Clocks and independent waiting rules still apply. A browser interruption can lose unsent text.
- **Next** · Start #178 for short-lived staff collision hints.

## 2026-12-15 · [#176](https://github.com/decagondev/freshdesk-lite/issues/176) · Require review before applying a suggested classification

- Offer a simulated classification for one clear public option in an unanswered field. Bind the explanation and review to the agent, ticket and form. Confirm through the existing field validation and ticket history.
- **Verification** · Check eleven labelled cases, private note isolation, invalid choices, retirement, cross-workspace access, replay and simultaneous editing. Preserve an unsent reply during mobile confirmation. BUG-047 corrects the fixture for note creation. See the linked PR for results.
- Disable classification in Connectors to prevent preview and confirmation. Correct earlier choices through ordinary ticket edits. The local matcher recognises literal labels and can miss paraphrases.
- **Next** · Start #177 for reusable action previews.

## 2026-12-15 · [#175](https://github.com/decagondev/freshdesk-lite/issues/175) · Collect correctable feedback on assisted drafts

- Let staff rate their own recent suggestions with a listed reason. Administrators can disable feedback, store it locally or also record a minimal simulated connector event. BUG-046 closed after the public CI run passed.
- **Verification** · Compare the complete event payload with four allowed fields. Test cross-workspace and ownership denial, stale edits, concurrent saves, retries after revocation and mobile correction after discard. See the linked PR for results.
- Switch feedback off to prevent new ratings and retries. Existing versions remain available after re-enabling. Only synthetic local events are recorded.
- **Next** · Start #176 for classification suggestions with explicit confirmation.

## 2026-12-15 · [#174](https://github.com/decagondev/freshdesk-lite/issues/174) · Review knowledge excerpts in the ticket composer

- Search the current team library from private notes and published public articles from replies. Recheck ticket access, destination and revision on explicit insertion. Preserve separate editable drafts.
- **Verification** · Compare search and reviewed insertion after withdrawal, replacement, team removal and reduced ticket access. Verify workspace isolation and replay. Switch composers on mobile with a private marker and confirm the public text stays unchanged. BUG-045 records the corrected preview and control ambiguity. See the linked PR for results.
- Withdraw individual sources or disable staff guides. Insertion sends nothing. Already inserted text remains editable and saved notes follow ticket access.
- **Hosted checks** · The original checks stopped before checkout on PR #258 (BUG-046). All 270 local checks, the PR link, synthetic gallery, three-browser pilot and historical recovery drill passed. The 10,000-ticket pilot recorded inbox p95 of 232 ms and timeline p95 of 106 ms.
- **Visibility** · Made the repository public after reviewing history, issue records and workflow logs. The board remains private. Standard hosted checks still gate merges. Only the static journal goes to Cloudflare.
- **Next** · Verify Quality on the public PR before claiming #175.

## 2026-12-15 · [#173](https://github.com/decagondev/freshdesk-lite/issues/173) · Publish versioned staff guides by team

- Give administrators a separate, opt-in staff library. Save the audience with each revision, approve both together and check current membership on each read.
- **Verification** · Compare public search, direct links, service articles and changes, and suggested replies through a draft, approval, team transfer, withdrawal and roster revocation. Check cross-workspace denial, stale approval, command replay and mobile administration. See the linked PR for results.
- Withdraw one guide or disable the library to hide approvals without losing history. Previously viewed text cannot be recalled.
- **Next** · Start #174 for reviewed guide insertion.

## 2026-12-15 · [#172](https://github.com/decagondev/freshdesk-lite/issues/172) · Synchronise reviewed tracker status and private excerpts

- Let staff explicitly map status in either direction and review an edited excerpt before sharing it. Keep imported discussion private and suppress duplicate, older and echoed events.
- **Verification** · Replay reversed statuses, withheld comments, concurrent receipts and changes during pause. Verify scoped access, zero public replies, a single private note and mobile review invalidation. BUG-044 records the corrected status command type check. See the linked PR for results.
- Pause the individual link or disable the simulated connector. Preserve prior decisions. A staff-approved ticket transition uses existing workflow rules and may trigger the configured resolution notice.
- **Next** · Review #113 and start #173 for internal guidance.

## 2026-12-15 · [#171](https://github.com/decagondev/freshdesk-lite/issues/171) · Review tracker hand-offs and reconcile uncertain creates

- Enable a simulated Jira-compatible tracker independently of GitHub. Review an edited summary and link an example or create one issue. Check the original operation after a lost response before accepting another attempt.
- **Verification** · Verify concurrent confirmation, delayed lookup, definitive absence, permission denial, disabled dispatch, scope loss, retained GitHub reference and mobile review invalidation. See the linked PR for results.
- Disable the simulated installation and retain links. An in-flight action may finish. Reconcile uncertain work when enabled again. No live adapter or external send.
- **Next** · #172 adds status mapping and reviewed discussion with loop prevention.

## 2026-12-15 · [#170](https://github.com/decagondev/freshdesk-lite/issues/170) · Commit reviewed merges and preserve original conversations

- Lock and recheck both tickets before archiving a duplicate. Retain the decision and each original audience, route new requester replies to the survivor and count one working case in inboxes and reports.
- **Verification** · Race commits and replay the winning receipt after new activity. Check private files, visibility loss, stale review, timers, surveys, mobile replies and mail through old or combined references. BUG-043 covers the retained number with only a newer mail reference. See the linked PR for results.
- A committed merge is permanent. Disable new commits while retaining the routing ledger. Review erroneous decisions before further replies. No messages, participants or files are moved.
- **Next** · #171 adds a simulated tracker adapter and reconciles uncertain issue creation.

## 2026-12-15 · [#169](https://github.com/decagondev/freshdesk-lite/issues/169) · Preview duplicate merges before changing a ticket

- Show the proposed survivor and duplicate, participant lists, file visibility counts, timers and outstanding deliveries. Explain ownership, company, channel and audience conflicts. Bind each preview to its viewer and versions.
- **Verification** · Compare command receipts, ticket versions and audit totals before and after replay. Test private documents, a stale version on either side, team restrictions, cross-workspace requests, uncertain email and a changed destination on mobile. See the linked PR for results.
- This preview is read-only. Restore the prior build to remove it. Use related cases for incompatible pairs and resolve outstanding sends before review.
- **Next** · #170 commits a reviewed decision and routes later replies without moving history.

## 2026-12-15 · [#168](https://github.com/decagondev/freshdesk-lite/issues/168) · Link related cases without sharing their histories

- Let staff link or unlink two visible tickets from either side with explicit reasons. Keep stable references and recheck both tickets before reads, edits and retries.
- **Verification** · Race opposite directions, replay commands, create a triangle, reject stale removal and change access to either ticket. Follow a link on mobile and confirm the other conversation stays separate. See the linked PR for results.
- Remove a link with its current reference. Retain earlier reasons and audit entries. Direct relationships confer no extra permissions and are never expanded transitively.
- **Next** · #169 previews duplicate merges and explains blockers before any write.

## 2026-12-15 · [#167](https://github.com/decagondev/freshdesk-lite/issues/167) · Export scoped aggregate reports in consistent pages

- Add 25-row CSV downloads and a separate aggregate reports permission for service identities. Reuse the dashboard query and verify both access and report revision for each page.
- **Verification** · Compare a mobile browser download, headline counts and averages with the service API. Test formula-like labels, private comment exclusion, changing team membership, transfer, revoked credentials, isolation, page replay and disabling. See the linked PR for results.
- Revoke the reporting identity or disable reporting. Existing read access grants no report permission. Downloaded files cannot be recalled. Keep the schema when withdrawing the application change.
- **Next** · Review #112 and begin #168 for case relationships.

## 2026-12-15 · [#166](https://github.com/decagondev/freshdesk-lite/issues/166) · Explain service outcomes and their denominators

- Compute elapsed reply and resolution averages, satisfaction counts and working target results over the same visible intake. Separate unanswered, reopened and missing responses and hide working measures when clocks are off.
- **Verification** · Compare four labelled requests, a hold, a missed deadline and a reopened cycle. Verify 80 elapsed minutes for first replies, 360 elapsed and 240 working minutes for resolution. Check empty scopes, isolation, mobile display and replay. BUG-042 records the corrected hand count. See the linked PR for results.
- Disable reporting to withdraw the view. Stopping clocks hides working measures while leaving elapsed outcomes available. Ratings count current valid answers only.
- **Next** · #167 adds paged downloads and scoped aggregate API access.

## 2026-12-15 · [#165](https://github.com/decagondev/freshdesk-lite/issues/165) · Report scoped intake and current workload by local date

- Add opt-in workload reports for administrators and scoped leads. Use a bounded local date range and current team, type and Product choices. Share filters through the page URL and evaluate each viewer independently.
- **Verification** · Reconcile the labelled spring clock change across midnight boundaries, retired fields, empty days, reassignment, duplicate commands and isolation. Open a mobile filter as a lead and revoke membership before replay. See the linked PR for results.
- Disable reporting in Reports. The view measures current workload among tickets created in the selected period. Older backlog and historical ownership snapshots are outside these counts.
- **Next** · #166 reconciles response, resolution, satisfaction and optional service outcomes.

## 2026-12-15 · [#164](https://github.com/decagondev/freshdesk-lite/issues/164) · Restrict feedback history and counts to current supervisors

- Show valid satisfaction counts by current team and paged rating history for administrators and scoped leads. Recheck ticket visibility and lead membership on every page. Mark earlier answers excluded when a request reopens.
- **Verification** · Move a rated ticket between groups, retry a previous page and compare staff, requester and service feeds. Verify isolation, tied timestamps, invalidation and mobile review. BUG-041 records the local filename collision and separate passing mail and survey suites. See the linked PR for results.
- Withdraw the supervisor view by restoring the previous build. Disabling surveys stops collection while preserving existing results. Previously viewed comments cannot be recalled.
- **Next** · #165 reports volume and workload by period and team.

## 2026-12-15 · [#163](https://github.com/decagondev/freshdesk-lite/issues/163) · Invite signed-in requesters to rate a resolution

- Let an administrator opt in to private portal surveys. Offer one expiring invitation per eligible resolution with a final score from one to five and an optional comment. Exclude responses from ordinary ticket conversations.
- **Verification** · Check opt-in on mobile, expiry, invalid scores, cross-workspace access, replay, competing submissions, closure, reopening and disabling. Confirm replies and customer notifications remain independent. See the linked PR for results.
- Disable surveys in Workflows to retire unanswered invitations. Preserve previously submitted evidence. Invitations stay inside the signed-in portal with no external send or public link.
- **Next** · #164 gives supervisors scoped satisfaction history and totals.

## 2026-12-14 · [#162](https://github.com/decagondev/freshdesk-lite/issues/162) · Qualify service clocks and stop alerts safely

- Compare seven labelled timelines offline and report discrepancies in normal evaluations. Let administrators stop measurement and deadline notices together, preserving prior evidence and ticket work.
- **Verification** · All seven matched with delivery off. Deliberately changing two labels surfaced both differences. An edited policy and 26 simultaneous deadlines produced 52 distinct local effects after losing workers before and after acceptance. Check stale revisions, isolation, retry, mobile stop and continued replies. See the linked PR for results.
- Keep alerts off during review. Stop both switches to retire current clocks. Restart the policy prospectively and enable alerts separately. Synthetic peak recovery does not establish production capacity.
- **Next** · Review #111 and begin #163 for optional customer feedback.

## 2026-12-14 · [#161](https://github.com/decagondev/freshdesk-lite/issues/161) · Warn group leads and escalate once per deadline

- Let administrators enable in-app lead alerts and set an elapsed warning window. Recheck the group, lead, ticket and target when accepting each scheduled action. Record each notice once and let the lead open the ticket from My alerts.
- **Verification** · Run two simultaneous planners and workers at both thresholds, replan after an edit, and change the owner, reply, roster or switch during a lease. Check workspace isolation, repeated saves and the mobile lead journey. See the linked PR for results.
- Clear Enable deadline alerts and run the scheduled worker to retire stale jobs. Retain the audit and ticket history. Delivery is local and depends on worker cadence and an eligible lead.
- **Next** · #162 compares shadow timelines and exercises recovery at peak load.

## 2026-12-14 · [#160](https://github.com/decagondev/freshdesk-lite/issues/160) · Filter scoped inboxes and saved views by deadline

- Show working targets, UTC due times, holds and policy revisions in expandable inbox rows. Personal views and exports use the same access checks. A saved deadline view returns no results when measurement is off.
- **Verification** · Compare controlled pending, due and overdue records, hidden teams, role removal and disabled policy results. Verify that Auckland and Los Angeles browser sessions show the same due instant as the staff timeline. See the linked PR for results.
- Due soon means the next 60 elapsed minutes. A ticket can match separate reply and resolution filters. Disable the calendar or targets to remove indicators and reset a saved view to return to the normal inbox.
- **Next** · #161 adds warning and escalation handling after the five-story W8 velocity review.

## 2026-12-14 · [#159](https://github.com/decagondev/freshdesk-lite/issues/159) · Explain resolution time through pauses and reopening

- Pin selected waiting statuses to each cycle. Staff can review intervals of counted, paused and out-of-hours time. Reopening starts a fresh cycle and closed follow-ups keep their own history.
- **Verification** · Verify a Friday start, two waiting reasons, a holiday and a pause after breach against hand-labelled results. Check policy changes, replay, agent and customer reopening, linked follow-ups, isolation and the mobile explanation. See the linked PR for results.
- Remove pause settings for future cycles or disable the targets to stop measurement. Preserve earlier versions and completed cycles. Waiting never defers a reply clock.
- **Next** · #160 adds due, overdue and paused views with scoped counts and ticket history.

## 2026-12-14 · [#158](https://github.com/decagondev/freshdesk-lite/issues/158) · Track first and subsequent public reply deadlines

- Replay public conversation events against pinned working hours and retain the first unanswered due time. Staff see UTC deadlines and measured reply history. Private notes and automated receipts leave the clock unchanged.
- **Verification** · Replay four labelled timelines at fixed instants, including a Friday intake, duplicate events and a reply exactly on time. Check policy edits, isolation, disabling and re-enabling, and the mobile staff journey. See the linked PR for results.
- Clocks measure posting to the conversation. Disable the calendar or targets to hide results and preserve the ledger. Review sparse calendars if no due time fits the calculation horizon.
- **Next** · #159 adds paused resolution clocks and explains working time through reopen and follow-up.

## 2026-12-14 · [#157](https://github.com/decagondev/freshdesk-lite/issues/157) · Preview service targets and preserve the chosen revisions

- Set workspace defaults and separate first reply, next reply and resolution minutes. Match company and priority together before company, priority and default. Store the choice after routing and at customer messages for future interval calculations.
- **Verification** · Compare overlapping rules in both orders, missing or unknown companies, disabled rules and policy changes. Verify idempotent publication, scoped history, stale calendar rejection and the mobile preview. BUG-040 covers saving a list of overrides. See the linked PR for results.
- Disable the policy or calendar to stop new selections. Preserve immutable decisions. Recording a later message does not restart an outstanding deadline.
- **Next** · #158 derives first and subsequent reply clocks from public conversation events.

## 2026-12-14 · [#156](https://github.com/decagondev/freshdesk-lite/issues/156) · Preview and version opt-in business calendars

- Administrators can publish local weekly shifts, overnight coverage and closed dates. The seven-day preview counts actual working minutes through time changes. The calendar starts off and leaves elapsed-hour reminders alone.
- **Verification** · Run nine labelled examples including missing and repeated local hours, a half-hour change and holiday carry. Check overlap, workspace access, stale edits, idempotent publication and mobile opt-in and reversal. See the linked PR for results.
- Clear the enable flag or publish an earlier definition as a new revision. Historical revisions remain readable. Repeat the calendar checks when the runtime time zone data changes.
- **Next** · #157 adds target selection by priority and company with explicit precedence.

## 2026-12-14 · [#155](https://github.com/decagondev/freshdesk-lite/issues/155) · Verify W7 correspondence recovery and restricted inbox latency

- Rehearse interrupted portal, alias, document, service and delayed work together. BUG-039 reduced repeated inbox checks by evaluating access per distinct assignment after the original queue p95 reached 2,510 ms.
- **Verification** · Restored 79 table fingerprints and four verified objects in 2,413 ms. Reconciled two mail recipients, nine signed receipts, one reminder and a withheld staff alert. Ten readers over 10,000 tickets measured inbox and conversation p95 of 147 and 89 ms before restore, 103 and 67 ms after. Repeated the W6 desk rehearsal. See the linked PR for results.
- Stop dispatch on any mismatch and reconcile independent receipts before resuming. The local workload shares many assignments. Check higher diversity and live providers separately.
- **Next** · #156 begins W8 with working calendars after the W7 journal release and epic review.

## 2026-12-14 · [#154](https://github.com/decagondev/freshdesk-lite/issues/154) · Deliver signed change references to scoped local subscribers

- Administrators can subscribe an active reader to one record type, pause delivery, rotate signing keys, reconcile missed acknowledgements and replay the same event. Revocation or removal cancels outstanding work.
- **Regression** · CI exposed a timing-dependent match between the status editor and waiting-rule guidance. BUG-038 narrows the browser check to the exact control.
- **Verification** · Check team transfer and workspace isolation, signature rotation, an offline receiver, duplicate attempts after a lost acknowledgement and cancellation before dispatch. Exercise recovery on a mobile screen. See the linked PR for results.
- The simulated receiver holds independent receipts and uses ephemeral signing keys. Pause and reconcile before removal. Live delivery and persistent signing remain open under #189.
- **Next** · #155 rehearses cross-channel recovery, access boundaries and latency for the W7 exit.

## 2026-12-14 · [#153](https://github.com/decagondev/freshdesk-lite/issues/153) · Separate private service notes from reviewed public replies

- Service notes have a distinct non-login author. A proposal requires staff review of the original requester, sender and exact text. Approval uses the current ticket version and standard message and simulated mail queues.
- **Verification** · Race retries for notes and approvals. Confirm one simulated send and reject altered text, changed destinations, stale access and unreviewed delivery. Verify mobile review preserves the staff draft and the portal only shows approved text. See the linked PR for results.
- Portal and simulated mail proposals support only the original requester. Revoke clients and disable review to stop new work. Reconcile previously approved mail separately and retain receipts.
- **Next** · #154 adds scoped event subscriptions and controlled replay.

## 2026-12-14 · [#152](https://github.com/decagondev/freshdesk-lite/issues/152) · Resume scoped integration reads across concurrent changes

- Add bounded service lists, public conversations and policy-checked document downloads. The change feed assigns positions after commit and signals removal when a record is deleted, withdrawn or leaves the team.
- **Verification** · Exercise equal timestamps, two readers and reverse commits. Check filtered batches, withdrawal, policy changes and private files. Follow a new portal request through the feed over loopback HTTP. See the linked PR for results.
- Local history grows with activity. Stop readers, revoke access and disable the routes to roll back. Preserve the change journal for a fresh sync.
- **Next** · #153 adds versioned notes and staff review of proposed public replies.

## 2026-12-14 · [#151](https://github.com/decagondev/freshdesk-lite/issues/151) · Issue and revoke scoped local integration accounts

- Administrators grant read, note and reply separately for a workspace or team. Credentials appear once, expire after a chosen interval and can be rotated or revoked. Successful requests update usage metadata.
- **Verification** · Race two identical issuance requests and verify one display. Check expiry, retirement, revocation, rotation and permission separation across two workspaces. Inspect synthetic receipts, audit events, diagnostics and mobile management. See the linked PR for results.
- Revoke individual clients or disable the local routes to roll back. Preserve audit metadata. Lost credentials require rotation. No external connection is enabled.
- **Next** · #152 adds incremental reads and reference data through the scoped service API.

## 2026-12-14 · [#150](https://github.com/decagondev/freshdesk-lite/issues/150) · Preview waiting reminders and automatic closure

- Two optional rules use elapsed hours. A pending request can show a staff-only follow-up flag. Automatic closure uses the normal lifecycle for a resolved request. Each action records its own rule revision.
- **Verification** · Preview Friday to Sunday, disable only the reminder, insert a customer reply after leasing and reconcile a completed closure after lost acknowledgement. Check staff visibility, workspace isolation and mobile settings. See the linked PR for results.
- Disable either rule to invalidate earlier work or pause the worker. Any later ticket change cancels the old action. Existing closures remain in history. These timers include nights and weekends.
- **Next** · #151 adds scoped, expiring identities for simulated integration clients.

## 2026-12-14 · [#149](https://github.com/decagondev/freshdesk-lite/issues/149) · Recover delayed ticket actions without repeating them

- Administrators can pause a workspace and schedule a harmless test. The local worker leases jobs for sixty seconds, checks ticket versions and commits a unique receipt with each effect.
- **Verification** · Race two workers under a controlled clock. Lose acknowledgement after acceptance, expire a lease, pause mid-flight, reject an obsolete ticket and exhaust three attempts. The browser verifies pause, resume and completion. See the linked PR for results.
- Pause the workspace and stop the worker to roll back. Retain leases and effect receipts. Local passes run on demand. Handlers may enqueue delivery but cannot send within the transaction.
- **Next** · #150 adds optional waiting reminders and automatic closure to the worker.

## 2026-12-14 · [#148](https://github.com/decagondev/freshdesk-lite/issues/148) · Review attachments and recipients together in email

- Incoming MIME documents are screened before linking. Outgoing review binds the recipient list, reply and file digests together. Dispatch rechecks access while loading files. The simulated message limit is 2 MiB including encoding.
- **Verification** · Compare decoded multipart fixtures and replay duplicate events and lost acknowledgements. Reject changed recipients, removed access, private files, oversize mail and unavailable screening. Replace an attachment in the browser and confirm again. See the linked PR for results.
- Pause routing and dispatch, disable documents and reconcile uncertain receipts before rollback. The simulator retains synthetic MIME receipts. Real transport and scanning remain unverified.
- **Next** · Review file exchange under #109 and start #149 for reliable delayed actions.

## 2026-12-14 · [#147](https://github.com/decagondev/freshdesk-lite/issues/147) · Share portal files with short-lived download access

- Requests, follow-ups, portal replies and staff notes accept up to three screened documents. File links last sixty seconds and recheck the viewer, team, ticket, message visibility and workspace policy on each read.
- **Verification** · Mobile requesters upload two files and download a public response. Tests reject copied links, expired grants, private-note access, stale retries, removed staff and access after ticket transfer. A follow-up keeps its own files. See the linked PR for results.
- Turn off the document policy to stop downloads. Preserve linked files and their metadata. Previously saved local copies cannot be recalled.
- **Next** · #148 adds reviewed attachments to simulated incoming and outgoing mail.

## 2026-12-14 · [#146](https://github.com/decagondev/freshdesk-lite/issues/146) · Screen configured documents and quarantine unverified uploads

- Administrators select plain text, PNG or JPEG and a size limit. Uploads default to off. Withheld counts explain incomplete transfers, mismatches, rejected files and simulated outages without revealing filenames.
- **Verification** · Golden cases exercise text, image decoding, mismatches, limits, rejection and unavailable screening. Tests cover retries, policy revisions, workspace and owner boundaries, and the mobile administration page. See the linked PR for results.
- Switch documents off to roll back. Preserve metadata and private storage. The simulator gives no real screening assurance and grants no download permission. A second slow browser installation interrupted CI. The job now allows 22 minutes for every existing check (BUG-035).
- **Next** · #147 attaches eligible files to portal messages and rechecks access at download.

## 2026-12-14 · [#145](https://github.com/decagondev/freshdesk-lite/issues/145) · Stage documents in private storage

- The desk reserves metadata and stores synthetic bytes separately. An operator can count and clean expired uploads per workspace. The initial limit is 1 MiB per file and one hour for unlinked reservations.
- **Verification** · Fault injection stops a transfer after publication. Concurrent retries produce one completion. Checks cover invalid hashes, corruption, cross-workspace and owner denial, blocked direct URLs, partial cleanup and a retained message reference. See the linked PR for results.
- Stop transfers and cleanup to roll back. Preserve migration 046 and private files at the same checkpoint. Host permissions still apply. The adapter confers no public download access.
- **Next** · #146 adds format policy, quarantine and simulated screening before user access.

## 2026-12-14 · [#144](https://github.com/decagondev/freshdesk-lite/issues/144) · Hold delivery reports and sender bursts for review

- Automatic replies cannot trigger acknowledgements. Administrators can inspect the receiving mailbox and dismiss possible vacation responses, reports and excess mail. Aliases share a twelve-message rolling minute for each verified sender.
- **Verification** · Replay ten labelled examples and a repeated provider event. Two workers compete for one slot. Advance a controlled clock to the exact reset boundary, compare separate mailboxes and workspaces, and verify dismissal in the browser. See the linked PR for results.
- English subject hints can flag genuine requests. Pause routing and notices before reverting the admission policy. Retain migration 045 and held records, then recheck loop prevention before resuming.
- **Next** · Review the six mailbox stories under #108, then start #145 for private file storage.

## 2026-12-14 · [#143](https://github.com/decagondev/freshdesk-lite/issues/143) · Limit quotations to recipients who have seen the original

- Agent email has plain and formatted variants. Staff can review one public quotation and its recipients. A requester can see their own message. Previous staff replies need confirmed delivery to each receiving address.
- **Verification** · Compare decoded MIME to the golden fixture for markup and Unicode. Check private notes, added copies, changed delivery evidence, replay, workspace isolation and mobile review. See the linked PR for results. The first CI run timed out during browser journeys after a slow setup. BUG-035 records the retry.
- Disable new quotations and formatted sends to roll back. Keep the renderer for queued envelopes. Only the local simulator has been exercised.
- **Next** · #144 adds automatic mail detection and per-mailbox burst controls.

## 2026-12-14 · [#142](https://github.com/decagondev/freshdesk-lite/issues/142) · Review CC recipients before sending

- Email replies start with the requester alone. Agents can review up to ten copies. Editing the draft or list clears confirmation. Staff can check each delivery on one message.
- **Verification** · Three intended recipients got one simulated delivery each after a lost acknowledgement. Tests cover suppression before and after confirmation, workspace isolation, private notes, removed and hidden recipients, and the narrow-screen review flow. See the linked PR for results.
- Pause dispatch and disable new copy approvals to roll back. Keep migration 044 and the worker for existing receipts. Approved visible headers stay fixed even if a later block stops one delivery. Live mail stays gated.
- **Next** · #143 adds safe formatted replies and quotations for eligible recipients.

## 2026-12-14 · [#141](https://github.com/decagondev/freshdesk-lite/issues/141) · Show staff who was copied on each incoming message

- Incoming messages record a bounded list of To and CC addresses. The staff timeline separates the lists by message and removes duplicates, aliases, the author and hidden recipients. A copied address confers no access.
- **Verification** · Checked mixed case, grouped addresses, missing headers, 20 and 21 participants, replay, changed recipients, another workspace and a copied sender with and without verified identity. Verified the two-message history in a browser. See the linked PR for results.
- Hide the participant list and stop new collection to roll back. Keep the stored history. This change does not copy anyone on outgoing replies. Local staging only.
- **Next** · #142 adds deliberate review of the final reply audience.

## 2026-12-14 · [#140](https://github.com/decagondev/freshdesk-lite/issues/140) · Route replies through the original receiving mailbox

- The composer shows the permitted sender and receiving address. Simulated dispatch checks that the saved sender still belongs to the active mailbox. Pausing holds queued replies and customer updates without changing the sender.
- **Verification** · Used two aliases with identical subject, customer and message identifier. Compared From, Reply-To and thread headers after assignment, replay, pause and resume. Confirmed both follow-ups returned to their original tickets and ran the simulated mail pilot. See the linked PR for results.
- Pause dispatch before rollback and preserve the mailbox registry and queued snapshots. An attempt already handed to the simulator may finish. Live verification remains open.
- **Next** · #141 records incoming To and CC participants without expanding access.

## 2026-12-14 · [#139](https://github.com/decagondev/freshdesk-lite/issues/139) · Register simulated mailbox identities and aliases

- Administrators can reserve a receiving address, aliases and permitted sender, select a default team and pause new arrivals. Tickets keep their mailbox independently of ownership. The existing pilot address is retained.
- **Verification** · Registered two workspaces, rejected overlapping aliases and an unrelated sender, replayed intake, retired default teams between receipt and processing, and followed a conversation through a second address. Verified browser setup and pause. BUG-031 records recovery from an interrupted board claim. BUG-032 covers registering the second test mailbox. BUG-033 fixes an early click on the pause control while settings load. BUG-034 separates historical setup. The W0 restore finished in 783 ms with zero missing rows. See the linked PR for results.
- Pause the mailbox before reverting intake. Keep address ownership, envelope evidence and history. Outbound routing for new identities remains separate. No live mail configuration changed.
- **Next** · #140 carries the original mailbox into composition and simulated dispatch.

## 2026-12-14 · [#138](https://github.com/decagondev/freshdesk-lite/issues/138) · Apply reviewed batches with per-ticket recovery

- Supervisors can confirm an eligible subset. Each row passes live permission, version and completion checks through the normal ticket update. Accepted work can resume after interruption without duplicating alerts.
- **Verification** · Interrupted a four-ticket batch after one write. Revoked a team, changed a version, replaced the service and retried twice. Two assignments and two alerts remained, one row was unavailable and one stale. Verified a new closure requirement, successful closure, tag replay and browser confirmation. The first five W7 closures informed the updated estimate. See the linked PR for results.
- Keep receipts when disabling the commit route. Correct ownership and tags with a new review. Closed cases require linked follow-up. Local staging only.
- **Next** · #139 introduces mailbox identities after the team permissions review.

## 2026-12-14 · [#137](https://github.com/decagondev/freshdesk-lite/issues/137) · Preview bulk changes without writing tickets

- Administrators and scoped leads can preview owner changes, tags and closure for up to 25 selected tickets. A read-only snapshot separates eligible, unchanged, blocked, closed, stale and unavailable work. Leads can act only on teams they lead.
- **Verification** · Compared a mixed seven-row preview with expected counts and verified the ticket, receipt, audit, tag and alert tables were unchanged. Checked replay, duplicate selections, cross-workspace isolation and a browser change of action. BUG-030 records the locator correction. See the linked PR for results.
- Preview does not grant permission to apply changes. Revert the route and inbox controls to remove it. Local staging only.
- **Next** · #138 applies reviewed changes with separate results and retry protection for each ticket.

## 2026-12-14 · [#136](https://github.com/decagondev/freshdesk-lite/issues/136) · Filter saved queues by approved answers

- Agents can save a choice, date, checkbox or numeric answer as a queue filter. Inactive fields and invalid values yield a warning and no results. The same type and access checks apply to counts, pages and downloads.
- **Verification** · Compared every page with a reference set of 10,000 requests before and after restricting staff access. Checked index use, false and zero, replay, a second workspace, retirement and withdrawn approval. Recovered local staging, the demo and journal after a restart recorded in BUG-029. See the linked PR for results.
- Filtering is off by default. Withdraw approval to disable a filter and preserve earlier answers. Local staging only.
- **Next** · #137 previews bulk assignment, tags and closure without changing tickets.

## 2026-12-14 · [#135](https://github.com/decagondev/freshdesk-lite/issues/135) · Publish three levels of dependent choices

- Administrators can link choices on the same form using stable keys. Both the portal and desk clear incompatible answers when a parent changes. A single save records the removals and rejects explicitly mismatched selections.
- **Verification** · Changed a product during mobile intake and again on the desk. Tested a stale form, replay, a retired option, conditional completion, conflicting submissions, cycles, depth limits and separate types and workspaces. See the linked PR for results.
- Retire branches from the leaves upwards. Keep historical keys and revisions. Reactivate parents first to restore a branch.
- **Next** · #136 adds indexed answer filters to queues and saved views.

## 2026-12-14 · [#134](https://github.com/decagondev/freshdesk-lite/issues/134) · Enforce staff visibility across linked work

- The queue and its page download share the same scoped result. Customer and company histories, related links, calls, chat, screenshots, saved replies, engineering requests and draft evidence now check ticket access. Restricted staff can use these tools on visible cases.
- **Verification** · Removed a group member during a simulated draft. Retried an earlier edit, call and screenshot grant, checked related totals and links, and confirmed a queued alert and engineering request stayed unsent. Tested a browser download and a revoked bookmark. BUG-027 records the updated cross-workspace draft check. See the linked PR for results.
- Downloads already held by staff cannot be recalled. Restore the previous limited route list before reverting scoped reads. No external provider was enabled.
- **Next** · #135 adds dependent choices to agent and portal forms.

## 2026-12-14 · [#133](https://github.com/decagondev/freshdesk-lite/issues/133) · Define restricted agents and scoped team leads

- Administrators can limit agents to their own cases in joined groups and leads to assigned work in groups they lead. Unassigned work and outside groups require independent exceptions. The default workspace role stays unchanged.
- **Verification** · Compared seven policies across nine tickets plus another team and workspace. Checked existing sessions, removal, stale saves, replay and an authorised claim. W6 release checks confirmed all ten journal assets, seven mobile pages and the local staging build. See the linked PR for results.
- Review assignments before narrowing access. Restore the last approved settings to roll back. Auxiliary ticket surfaces remain closed to limited roles while their scoped paths are added.
- **Next** · #134 applies the policy to related histories, files, draft evidence, channels and other indirect reads.

## 2026-12-14 · [#132](https://github.com/decagondev/freshdesk-lite/issues/132) · Rehearse two configurable desks and restore their history

- A product support desk and a severity-based desk each completed intake, team claim, resolution and reopening. Returning both to simple intake kept their earlier answers and did not repeat any of the eight simulated deliveries.
- **Verification** · The Windows rehearsal restored 64 matching tables in 1,817 ms. With 10,000 tickets and ten readers the configured inbox and timeline p95 were 108 ms and 83 ms. Both measured 38 ms after restoring defaults. Tested isolation, replay and both browser journeys. See the linked PR for results.
- Keep sending paused for rollback. Restore the simple default and retain revisions and receipts. Live mailbox, AI reviewer, connector and channel checks remain open. No helpdesk service is published.
- **Next** · Verify the W6 journal release and local service, then start W7 with #133 for group-restricted staff roles.

## 2026-12-14 · [#131](https://github.com/decagondev/freshdesk-lite/issues/131) · Opt in to assignment and customer reply alerts

- Staff can choose each alert independently. Local notices link to the signed-in desk without a subject or conversation content. The worker checks ownership, membership and preference again before accepting a delivery.
- **Verification** · Replayed assignments and replies. Transferred a ticket away and back, disabled alerts and removed membership before dispatch. Confirmed cancelled deliveries, checked a staff link in the browser and reran the customer recipient matrix. See the linked PR for results.
- Both preferences start off. Turning one off cancels its pending alerts. Pause local sending before rollback and preserve the receipts for review. External delivery remains unverified.
- **Next** · #132 rehearses two configured workspaces, queue performance, restore and the W6 journal release.

## 2026-12-14 · [#130](https://github.com/decagondev/freshdesk-lite/issues/130) · Send simulated customer updates once per public action

- Mail operations can enable receipt, public reply and resolution notices. They use the verified original requester, omit ticket content and share the local delivery simulator. A reply already queued as email gets no second notice.
- **Verification** · Compared nine actions with a recipient matrix and replayed commands. Confirmed private notes and assignments sent nothing to customers. Tested paused dispatch, late suppression, two workers and disabling before processing. See the linked PR for results.
- Off by default. Disabling cancels queued customer notices. Keep the event and receipt history on rollback. Only local simulation is wired and live mail remains unverified.
- **Next** · #131 adds opt-in staff alerts with an ownership check at delivery.

## 2026-12-14 · [#129](https://github.com/decagondev/freshdesk-lite/issues/129) · Save and restore personal inbox views

- Agents can combine queue, group, type, status, tag, priority and search in a named personal view. Bookmarks recheck references and the original team membership before returning counts or results.
- **Verification** · Verified tied timestamps, cursor replay, ownership, foreign workspace isolation and a membership removal between pages. Restored a phone-width bookmark after a type retired and confirmed an explicit warning and zero results. See the linked PR for results.
- Delete a view to remove its bookmark. Reverting the view routes keeps the saved filter data and does not change tickets. Workspace-wide reading remains the default until the restricted roles in W7.
- **Next** · #130 adds simulated customer notifications for public changes.

## 2026-12-14 · [#128](https://github.com/decagondev/freshdesk-lite/issues/128) · Apply and remove workspace tags

- Agents can edit comma-separated tags on a ticket and see them in the inbox. Matching folds case, spacing and Unicode variants while retaining the first display spelling in each workspace. History lists actual additions and removals.
- **Verification** · Exercised concurrent removal and replay, separate workspace spellings, an unrelated addition during a browser conflict and rollback at the workspace limit. Portal history excluded tags. See the linked PR for results.
- The initial limits are 12 tags per ticket, 40 characters per tag and 500 distinct tags per workspace. Revert the editor and keep the directory and change history for recovery.
- **Next** · #129 combines these tags with other filters in saved personal views.

## 2026-12-14 · [#127](https://github.com/decagondev/freshdesk-lite/issues/127) · Show customers only the public fields for their request type

- Customers can switch forms without losing draft answers. If a form changes during entry, the desk reloads the questions and asks for review. The portal checks current visibility again when displaying an existing request.
- **Verification** · Submitted by keyboard at phone width, changed types and renamed a question mid-entry while retaining zero and the request text. Verified replay, cross-workspace denial, rejection of staff and hidden fields and removal of newly private answers from reads. See the linked PR for results.
- Only active public fields are delivered. Switching to the simple default and retiring configured types restores basic intake. Keep historical answers and form revisions for staff.
- **Next** · Review the six stories under #105, then start #128 for workspace tags.

## 2026-12-14 · [#126](https://github.com/decagondev/freshdesk-lite/issues/126) · Require answers before completing a workflow step

- Administrators can require answers by type when entering Pending, Resolved or Closed. The same lifecycle check applies to custom labels. Missing answers receive an explanation beside the field and the first one gets focus.
- **Verification** · Verified a failed resolution left the ticket, priority, answers and audit events untouched. A corrected retry saved zero and false once. Checked closure, retired fields, workspace isolation and customer reopening. See the linked PR for results.
- Open stays available on customer replies. Hidden or retired fields and retired types suspend their requirements. Clear the requirement settings to revert without changing answers.
- **Next** · #127 adds customer form selection and public answer display.

## 2026-12-14 · [#125](https://github.com/decagondev/freshdesk-lite/issues/125) · Validate ticket answers and preserve concurrent edits

- Creation and staff edits now share one field validator. The editor submits only changed answers and preserves an unsaved value during a version conflict. History records the actor, ticket version and form revision for each change.
- **Verification** · Raced two staff edits and retried the losing patch. Verified both zero and false survived. Checked unknown, foreign and hidden keys, stale forms, replay, clearing one answer, and history across a label change. The issue claim recovered after a temporary GitHub error. See the linked PR for results.
- Retain answer history and revisions when disabling editing. Switching type loads its own fields after saving and keeps earlier answers under their original type.
- **Next** · #126 enforces required answers on lifecycle transitions.

## 2026-12-14 · [#124](https://github.com/decagondev/freshdesk-lite/issues/124) · Define typed fields on request forms

- Administrators can order text, number, date, checkbox and single-choice fields. Each field has a stable ID and a visibility setting. Publication checks existing values before changing limits, choice keys or public access.
- **Verification** · Added 19 labelled value cases covering false, zero, ranges, leap years and choice keys. Tested browser editing, duplicate keys, replay, isolation, retirement and earlier answers after a choice rename. See the linked PR for results.
- Retire a field to stop new entry and retain existing values. Keep published revisions and stored answers on rollback. A different data kind requires a new field.
- **Next** · #125 uses these definitions for ticket answers and their history.

## 2026-12-14 · [#123](https://github.com/decagondev/freshdesk-lite/issues/123) · Publish ordered request types and a default intake form

- Administrators can order types and choose the default form, instructions and whether subject or message comes first. New cases retain the type and form revision. Publishing a different default leaves existing requests alone.
- **Verification** · Published different defaults in two workspaces and reopened a case after its type retired. Checked replay, invalid defaults, stale form submission, keyboard retry and a browser journey from publication to agent review. See the linked PR for results.
- Switch to the simple form before retirement. Preserve type records and published revisions when rolling back. Customers can select a different type in the upcoming portal story.
- **Next** · #124 introduces typed field definitions, visibility and ordering.

## 2026-12-14 · [#122](https://github.com/decagondev/freshdesk-lite/issues/122) · Map custom status labels to the four lifecycle states

- Administrators can publish, rename and retire staff labels under Workflows. Stable keys keep their lifecycle meaning. Agents see the current label and a snapshot of each earlier change. Customers see only the default states.
- **Verification** · Renamed two waiting reasons, rejected stale updates and foreign labels, replayed publication and exercised retirement in the browser. Tested same-state changes, invalid transitions, customer reopen, resolution and closed follow-up. See the linked PR for results.
- The custom labels are optional. Retire them and return active cases to their underlying states before rollback. Retain revisions for historical reads.
- **Next** · #123 adds workspace ticket types and default form layouts.

## 2026-12-14 · [#121](https://github.com/decagondev/freshdesk-lite/issues/121) · Claim work from a shared team queue

- Agents can filter the inbox to one team, their own groups or tickets without a group. The same filters apply to All, Mine and Unassigned counts. Claiming keeps the original queue and its search filters.
- **Verification** · Two browser sessions contested one ticket and saw one winner. After transfer both views agreed on the empty source and one unassigned destination. Replayed paging with tied timestamps, checked mobile width and verified membership changes and workspace isolation. See the linked PR for results.
- Team membership limits claiming. Workspace-wide reading remains the default until the visibility policy in W7. Reverting the inbox filter leaves team assignments and property history intact.
- **Next** · Review the seven stories under #104, then start #122 for configurable statuses.

## 2026-12-14 · [#120](https://github.com/decagondev/freshdesk-lite/issues/120) · Transfer tickets between teams and individual owners

- Dispatchers can choose a team and an eligible owner in one save. A move drops incompatible ownership. Removing staff releases their open work and retiring a group returns its active cases to the unassigned inbox. Closed records stay unchanged.
- **Verification** · Raced two transfers, replayed a save, rejected foreign teams and inactive owners, and checked staff history after a rename. The browser shows the new team and unassigned owner together. Portal reads excluded both teams. See the linked PR for results.
- Retirement does not automatically return assignments on reactivation. Use property history to restore them deliberately. Before rollback, clear active group assignments and retain the change log. The first five W6 closures averaged 12.2 minutes apart. Extrapolating across 61 more stories gives about 12.5 hours before any extra integration and recovery work.
- **Next** · #121 adds shared queues and a two-browser claim check.

## 2026-12-14 · [#119](https://github.com/decagondev/freshdesk-lite/issues/119) · Manage support groups and team leads

- Administrators can name, retire and restore teams. Leads can edit ordinary membership in their active groups. Each change keeps the label and roster as they stood at the time.
- **Verification** · Checked conflicting saves from two browser sessions, cross-workspace isolation, duplicate submissions, staff eligibility, retirement and reactivation. Reinviting a former lead did not restore membership. See the linked PR for results.
- Retirement retains the roster for deliberate reactivation. Remove access before reactivation if responsibilities have changed. To roll back, revert the group routes and editor and retain the revision tables and deactivation cleanup.
- **Next** · #120 adds versioned transfers between teams and individual owners.

## 2026-12-14 · [#118](https://github.com/decagondev/freshdesk-lite/issues/118) · Show staff recent customer and company cases

- Agents can expand recent cases in a conversation and open a ticket in a separate tab. Counts reflect visible cases and paging excludes newer arrivals until refresh.
- **Verification** · Compared staff, peer and requester reads across two companies and workspaces. Verified stable cursor replay, link reversal, public history isolation and browser paging with an unsent reply. See the linked PR for results.
- The history endpoint is read-only. Reverting this view leaves tickets and contact links unchanged.
- **Next** · #119 adds support groups, membership and leads.

## 2026-12-14 · [#117](https://github.com/decagondev/freshdesk-lite/issues/117) · Keep each case associated with its original company

- Staff can create and rename companies, set a contact’s company and override the company on an individual ticket. New cases inherit the current company and older cases keep their association.
- **Verification** · Moved a contact between two companies, compared new and old cases, verified stale edits, replay, foreign keys and denied a same-company portal read. Tested creation, rename, assignment and removal in the browser. See the linked PR for results.
- Select No company to remove a link. Company labels reflect renames. Reverting the application leaves association IDs and case history intact.
- **Next** · #118 brings recent contact and company cases into the staff conversation.

## 2026-12-14 · [#116](https://github.com/decagondev/freshdesk-lite/issues/116) · Review and reverse verified requester links

- Administrators see contacts sharing a verified sender address and can explicitly link one to a verified requester. Membership revocation clears secondary links and records who acted.
- **Verification** · Verified two matching records, stale previews, competing retries, cross-workspace denial, revoked and reactivated membership, reversal and unchanged authors and portal access. Exercised link and unlink in a browser. See the linked PR for results.
- Unlink a mistaken association from Contacts. Manual addresses and messaging handles cannot establish identity. Keep the link history when rolling back.
- **Next** · #117 adds company context while preserving the organisation originally assigned to each ticket.

## 2026-12-14 · [#115](https://github.com/decagondev/freshdesk-lite/issues/115) · Keep workspace contacts independent of sign-in

- Staff can create, find and rename contacts without inviting anyone. Each original requester keeps a distinct author identity. Only verified intake paths supply channel evidence.
- **Verification** · Rebuilt synthetic contacts twice with the same address across two workspaces and two channels. Checked stable authors, no new login, concurrent create retries, stale edits, portal isolation and a browser directory journey. See the linked PR for results.
- Manual addresses stay unverified. Roll back the application while retaining the additional contact tables and original authors.
- **Next** · #116 adds a deliberate administrator review before linking a contact to a requester.

## 2026-12-14 · [#48](https://github.com/decagondev/freshdesk-lite/issues/48) · Review missed calls before creating a callback

- The opt-in simulator keeps one outcome per provider call. Only explicit staff confirmation schedules a callback. A later completion flags the existing task for review. Audio and transcripts are discarded.
- **Verification** · Ran six labelled sequences, competing confirmations, retry, late completion, workspace isolation, disable and browser review. Confirmed no automatic requests and no retained audio or transcript fields. See the linked PR for results.
- The original W0–W5 scope ends here. This is local staging with synthetic providers. Turning off call ingestion preserves existing tasks. Completion precedence is specific to the simulator.
- **Next** · #115 starts the separate W6 contact model. Keep live mail, AI review, connector sandbox and channel pilot checks open in #87, #183, #189 and #193.

## 2026-12-14 · [#47](https://github.com/decagondev/freshdesk-lite/issues/47) · Log calls and track private manual callbacks

- Staff can record an outcome, keep a private summary and complete a callback. Linking requires a verified reference. Unknown callers get independent requests with no public reply path.
- **Verification** · Checked two callers sharing one number, repeated submissions, callback completion, unconfirmed and unknown references, other workspaces and identical requester history. Browser coverage follows the call from entry through completion. See the linked PR for results.
- No audio, automated dialling or identity matching. Caller verification is a staff decision. Stop using the call form to revert to manual notes. Live pilots remain open in #193.
- **Next** · #48 adds a local simulation for missed call events with staff confirmation.

## 2026-12-14 · [#46](https://github.com/decagondev/freshdesk-lite/issues/46) · Rehearse opted-in messaging with a bounded reply window

- A simulated channel keeps sender identities independent of email, deduplicates provider events and routes staff replies to the original conversation. The composer shows eligibility and delivery state.
- **Verification** · Checked one millisecond before, at and after expiry, blocked dispatch at the boundary, duplicate and conflicting events, separate identities, template rejection, opt-out, STOP and private notes in the browser. See the linked PR for results.
- The channel starts disabled. Turning it off blocks queued work. The local simulator assumes verified inputs and ordered receipt. Live channel verification stays open in #193.
- **Next** · #47 adds manual call outcomes and callback requests.

## 2026-12-14 · [#45](https://github.com/decagondev/freshdesk-lite/issues/45) · Hand off a widget conversation to one ticket

- Staff can offer chat for 15 minutes. A verified visitor can opt in, receive public replies and retry after a disconnect. When staff are away the same request accepts an asynchronous follow-up.
- **Verification** · Dropped a browser acknowledgement, retried and checked a second client cursor. Verified one ordered thread, no duplicate messages or private activity, unavailable staff, end and expiry. See the linked PR for results.
- Chat polls while open. Closing or reloading discards the visitor session. Sign in to the portal to continue. Go offline to stop offering new chats. Live pilot evidence remains open in #193.
- **Next** · #46 rehearses one opted-in messaging channel with a simulated provider.

## 2026-12-14 · [#44](https://github.com/decagondev/freshdesk-lite/issues/44) · Embed public help and a verified offline request form

- The local widget searches published articles and takes a message for later follow-up. It uses a separate verification code without exposing previous requests or starting a portal session. The launcher keeps a portal fallback.
- **Verification** · Exercised a 360-pixel browser, Escape and focus return, public search, verified intake, fresh reopen and a second unlisted origin. Checked expired codes, wrong workspaces, duplicate submissions and staff exclusion. See the linked PR for results.
- Offline means agents are away. A connection is required. Remove the embed to fall back to the portal. Channel pilot checks remain open in #193.
- **Next** · #45 adds conversation handoff and recovery for a staffed widget.

## 2026-12-14 · [#43](https://github.com/decagondev/freshdesk-lite/issues/43) · Confirm one reviewed engineering issue per ticket

- Staff can preview a technical summary, confirm a simulated issue and open the result from the staff timeline. An uncertain result waits for reconciliation before another attempt.
- **Verification** · Verified concurrent clicks, denied access, stale previews, timeout before and after creation, one link and requester isolation. BUG-019 now checks repeated preview leaves the queue empty and preserves an unsent reply. See the linked PR for results.
- Turn off the installation to block dispatch. The local simulation uses no live repositories. Manual review cannot guarantee redaction. Sandbox evidence remains open in #189.
- **Next** · #44 begins W5 with the embedded help centre and verified offline form.

## 2026-12-14 · [#42](https://github.com/decagondev/freshdesk-lite/issues/42) · Notify one simulated Slack channel when work becomes urgent

- Admins can opt into one local channel. New urgent tickets and manual priority increases trigger a single alert with a reference, priority and staff link. Timeouts and expired leases require review before retry.
- **Verification** · Tested off by default, normal work, private notes, routed and manually raised urgency, rejected destinations, lost acknowledgements, receipt checks, expired leases and switching off in the browser. See the linked PR for results.
- Changing or removing the channel cancels pending jobs. Already dispatched messages can still arrive. No live messages were sent and #189 stays open.
- **Next** · #43 adds a reviewed GitHub escalation with one staff-only link.

## 2026-12-14 · [#41](https://github.com/decagondev/freshdesk-lite/issues/41) · Queue signed ticket references for local connectors

- Admins can enable, pause or remove two approved simulated destinations, inspect delivery history and replay failed deliveries. Jobs are committed with ticket creation and dispatched outside that transaction.
- **Verification** · Verified the exact four-field payload, signature, duplicate suppression after lost acknowledgement, three-attempt cap, leased concurrency, pause, removal, cross-workspace isolation and audited browser replay. See the linked PR for results.
- Local transport only. Remove a destination to cancel its queue. In-flight deliveries may arrive. Live sandbox checks stay open in #189.
- **Next** · #42 adds opt-in urgent Slack notifications using a simulated receiver.

## 2026-12-14 · [#40](https://github.com/decagondev/freshdesk-lite/issues/40) · Apply the first matching rule once on ticket creation

- New tickets record the routing version, rule and original outcome in the creation transaction. Staff can see why a ticket arrived even after a manual edit. An inactive target leaves it unassigned and retains the matched priority.
- **Verification** · Compared preview with portal and mail outcomes. Replayed a creation after reassignment and a duplicate delivery, tested inactive targets, disabled and unmatched rules, isolation, zero queued mail and the staff browser history. See the linked PR for results.
- Publish routing off to resume manual triage. Existing assignments and decisions stay intact. Checks use isolated local PostgreSQL 17.
- **Next** · #41 starts simulated connector delivery with minimal signed events.

## 2026-12-14 · [#39](https://github.com/decagondev/freshdesk-lite/issues/39) · Preview ordered creation rules before publication

- Admins can edit, reorder and disable rules, then preview a sample and see the first matching conditions and actions. Publication checks active staff, isolates workspaces and rejects stale edits.
- **Verification** · Seven labelled previews cover overlap, disabled rules, exact mailbox, literal text, portal, global off and no match. Checked read-only preview counts, permissions, invalid targets, retry and browser publication on isolated PostgreSQL 17. See the linked PR for results.
- Existing tickets are untouched. Routing defaults to off. The local Docker database timed out again, so checks use the separate loopback instance.
- **Next** · #40 applies the selected version once when a ticket is created.

## 2026-12-14 · [#185](https://github.com/decagondev/freshdesk-lite/issues/185) · Show and enforce issue ownership on the project

- Restored the Assignees field on Delivery and Epics, preserving filters and other fields. Backfilled eight started or completed epics. Claim now assigns and verifies both records before progress changes, preserving collaborators.
- **Verification** · Checked 56 started or completed records against the configured owner and confirmed the 92 remaining Todo items were untouched. Verified the saved views and tested retries, blocked tickets, missing owners and co-assignment. See the linked PR for results.
- The staging database timed out during readiness checks, so local regression uses a separate loopback PostgreSQL 17 instance. The normal CI database is unchanged. View settings can be restored independently of issue history.
- **Next** · #39 starts ordered routing previews after the W3 journal release.

## 2026-12-14 · [#38](https://github.com/decagondev/freshdesk-lite/issues/38) · Keep draft assistance disabled after evaluation

- Ran 100 frozen synthetic examples three times. Two ambiguous requests produced unrelated suggestions on all attempts. A topic check now rejects generic actions alone. The original result remains a failed release test.
- **Verification** · First run declined 114 of 120 mandatory cases. Regression replay declined 120 of 120, covered 153 of 180 answerable runs and matched the approved text and citation on all 153 drafts. Local p95 was 42.51 ms with zero provider fees, disclosures detected or automatic sends. Verified rollback to zero budget and compared canned and extraction baselines. See the linked PR for results.
- Keep the feature off. Replay is no longer unseen evidence. Require two independent human reviews, new held-out examples, approved cost and timing comparisons before activation.
- **Next** · #39 previews ordered creation rules. Independent draft qualification remains open under #183.

## 2026-12-14 · [#37](https://github.com/decagondev/freshdesk-lite/issues/37) · Review and edit source-linked suggestions

- Agents can check a labelled local suggestion against its public article, discard it or insert it into the editable public draft. Recheck the actor, ticket version and publication at insertion and send. Audit decisions without the text.
- **Verification** · Browser journeys exercise the linked article, discarded and edited drafts, explicit delivery, customer activity, source withdrawal and manual recovery. The email outbox stays empty until the ordinary send action. See the linked PR for results.
- Keep the daily budget at zero outside synthetic evaluation. Clearing the draft restores manual composition. Revert the review flow while retaining additive metadata.
- **Next** · #38 measures the local provider on a separate frozen evaluation set and keeps external review open.

## 2026-12-14 · [#103](https://github.com/decagondev/freshdesk-lite/issues/103) · Separate the MVP and post-MVP delivery plan

- Registered 11 post-MVP epics and 66 stories as repository issues and project cards. W6 has 18 configurable desk stories, W7 has 23 correspondence and integration stories and W8 has 25 optional extensions. The original 38 stay separate. The journal now recognises all nine product wave boundaries.
- **Verification** · Verified 77 Todo cards, 66 native parents and 109 exact dependency links. Added regression tests for the MVP boundary, wave exits, publishing controls, offline navigation and narrow screens. See the linked PR for results.
- Planning only. All new implementation stories follow W5. Only the static journal publishes at wave boundaries. Revert presentation changes independently and retain the planning records for board reconciliation.
- **Next** · #37 adds agent review, insertion and discard for the simulated draft provider.

## 2026-12-14 · [#36](https://github.com/decagondev/freshdesk-lite/issues/36) · Bound simulated reply suggestions

- Require one eligible published article, verify the citation and exact text, and recheck activity and source freshness. Enforce a two-second timeout and an atomic daily workspace budget that defaults to zero.
- **Verification** · The simulated provider passed 13 draft examples using the lab corpus. Service tests cover malformed, unrelated, changed and late results, simultaneous requests, withdrawal and no delivery. See the linked PR for results.
- Extraction only on local staging. Set the daily budget to zero to disable suggestions. Independent evaluation is still required.
- **Next** · #37 adds agent review, explicit insertion and discard.

## 2026-12-14 · [#35](https://github.com/decagondev/freshdesk-lite/issues/35) · Retrieve current public guidance for a draft

- Staff can explicitly retrieve up to three published revisions using the last public requester question. Screen sensitive topics locally. Keep notes, account details and files out of the evidence projection.
- **Verification** · The labelled evidence suite retrieved 10 of 10 expected guides and declined seven cases. Exact payload checks cover private notes, foreign workspaces, superseded text, withdrawal, access and source count. See the linked PR for results.
- The lexical filter is limited to the synthetic scenarios. No provider call or send occurs. Revert the evidence route to remove this capability.
- **Next** · #36 adds the optional bounded local provider and output validation.

## 2026-12-14 · [#34](https://github.com/decagondev/freshdesk-lite/issues/34) · Preview and insert a saved reply

- Search accessible replies by folder, name or text. Preview approved substitutions and recheck before inserting at the cursor in the editable public draft. Missing names block insertion.
- **Verification** · Browser coverage includes literal punctuation, repeated tokens, private templates, an email-only sender, caret placement, editing and explicit publication. No outbox item is created by selection. See the linked PR for results.
- Mail identities supply no verified name. Use wording without that field or revert the picker and preview route.
- **Next** · #35 retrieves eligible published evidence for an optional draft.

## 2026-12-14 · [#33](https://github.com/decagondev/freshdesk-lite/issues/33) · Manage personal and team replies

- Saved replies now have a name, folder, body and fixed visibility. Any staff member can manage their personal library. Administrators manage shared wording. Only three named placeholders are accepted. Edits and archive actions check versions and record an audit event without the text.
- **Verification** · Two staff browsers created, edited and archived replies. Unknown placeholders were rejected. Verified another administrator could not read or archive private text, agents could not edit team replies, and other workspaces and customer accounts had no access. See the linked PR for results.
- Archiving hides a reply while retaining its record. Revert the new routes and navigation to remove library access without dropping stored content.
- **Next** · #34 previews and inserts an approved reply into the public draft.

## 2026-12-14 · [#32](https://github.com/decagondev/freshdesk-lite/issues/32) · Search published guidance without losing a support request

- Public workspace help centres group articles by category and folder. Search ranks exact titles, title fragments and weighted English text. Stable links recheck publication on each read. A requester can browse while composing and bring a search back into an empty subject.
- **Verification** · The labelled search set placed 30 of 30 expected guides in the top three. All three unrelated queries returned no match. Verified workspace isolation, withdrawal on detail and search, and retention of the customer’s draft. See the linked PR for results.
- The relevance score describes a small English fixture set. Revert the guidance view to return to direct intake. The approved publication pointer remains authoritative.
- **Next** · #33 adds personal and shared reply libraries.

## 2026-12-14 · [#31](https://github.com/decagondev/freshdesk-lite/issues/31) · Draft and publish versioned help articles

- The team library stores category and folder with each saved revision. Agents can write drafts. Admins can approve a saved revision or withdraw the public article. Reading an article and finding it in search both follow the published version.
- **Verification** · Browser sessions published revision one, saved a private second draft, checked public text and search, rejected a stale withdrawal, approved revision two and withdrew it. Both public endpoints lost access immediately. Agent publication and wrong-workspace detail were refused. See the linked PR for results.
- The editor currently accepts plain text. Withdraw a publication to remove it from new reads. Keep revision history if the UI is rolled back.
- **Next** · #32 adds public browsing and ranked search before a customer submits a request.

## 2026-12-14 · [#30](https://github.com/decagondev/freshdesk-lite/issues/30) · Share a small screenshot with a request

- An off-by-default staging switch allows one small PNG or JPEG on a portal message, internal note or incoming email. The simulator validates and re-encodes the image. A failed screen leaves a placeholder. A short-lived download requires the right account and message visibility.
- **Verification** · Tested the default switch, invalid format, size, simulated outage, expiration, account and workspace isolation, a private note, MIME intake and a real browser upload and download. The W2 staging evidence is in [the mail runbook](docs/email.md). See the linked PR for results.
- Only synthetic images are appropriate here. A production scanner and live mail evidence are still required. Turn off the screenshot switch to stop uploads and downloads.
- **Next** · #31 starts article drafting and publication in W3. The real mailbox pilot remains open in #87.

## 2026-12-14 · [#94](https://github.com/decagondev/freshdesk-lite/issues/94) · Publish the journal at the end of each product wave

- The [public journal](https://freshdesk-lite.tomtarpeydev.workers.dev/) now uses the existing freshdesk-lite Worker. Ticket closeout refreshes the local export every time. Only the last Done story in each product wave triggers a Wrangler release from clean main. The helpdesk, preview feed and database stay local.
- **Verification** · Wrangler promoted the test snapshot. All ten assets matched the source bytes and seven views rendered at mobile width. Automated tests check the allowlist, repeat prevention, split traffic, current handover, stale exports and failed remote comparisons. See the linked PR for results.
- Manual test publication preceded the automatic release hook. The snapshot stays fixed until wave close. Evidence links need GitHub access. See [publication and rollback](docs/journal.md) for the previous Worker version.
- **Next** · #30 completes the local email wave with opt-in attachments and exercises the first automatic wave publication.

## 2026-12-14 · [#29](https://github.com/decagondev/freshdesk-lite/issues/29) · Review held mail and rehearse a route rollback

- Administrators can inspect queued age, failed attempts and suppressions, pause sending, restore the simulated route and review held messages. Each decision records a reason. A confirmed match must pass a fresh mailbox and participant check. The [local mail matrix](docs/email.md) records the exercise.
- **Verification** · Verified disabled routing returned 503 without a durable receipt, resumed after a simulated provider outage and dispatched once across two pause cycles. Three audited review decisions produced zero sends. Replayed the MIME cases and both local provider profiles. BUG-014 fixed HTML-only extraction. See the linked PR for results.
- Pause dispatch and disable intake before reverting the operator controls. External delivery, mailbox placement and live routing remain open in #87.
- **Next** · #30 adds opt-in attachment handling with scan and visibility checks.

## 2026-12-14 · [#28](https://github.com/decagondev/freshdesk-lite/issues/28) · Track recipient feedback and suppress failed destinations

- Verified callbacks now record delivery history. Feedback that beats the send receipt is reconciled when acceptance arrives. A complaint or permanent bounce blocks the staff composer, new queue entries and pending dispatches. A private note remains available.
- **Verification** · Exercised early feedback, invalid verification, a mismatched recipient, duplicate terminal events, deferred events, late delivery and retry suppression. The browser displays the reason and history. A suppressed retry never reached the simulator. See the linked PR for results.
- Do not roll back to a sender that ignores suppression. Pause dispatch and retain all recipient records. Already dispatched attempts cannot be recalled. Live verification stays open under #87.
- **Next** · #29 adds the held-mail queue, pause controls and cutover rehearsal.

## 2026-12-13 · [#27](https://github.com/decagondev/freshdesk-lite/issues/27) · Queue public email replies and recover uncertain sends

- A public reply to an email ticket now commits with one outbox row. The simulated worker preserves the recipient, reply chain, body and send key across restarts. Staff see queued, uncertain or accepted after refreshing. Private notes and portal-only replies stay out of mail.
- **Verification** · Forced a failed enqueue and verified rollback. Dropped the response after acceptance and retried with two workers. The durable receiver contained one email with the expected parent and matching final Message-ID. Browser checks covered all three labels. Late retries stopped outside the local safety window. See the linked PR for results.
- Pause by stopping the local send command. Retain uncertain rows for reconciliation. A simulated acceptance is no evidence of live delivery.
- **Next** · #28 records delivery feedback and checks suppression before enqueue and dispatch.

## 2026-12-13 · [#26](https://github.com/decagondev/freshdesk-lite/issues/26) · Route parsed mail into the correct conversation

- Fetched mail can start, extend, reopen or follow a closed email ticket. Routing locks matching tickets and records the message identity in the same transaction. Conflicting evidence stays held. Automated and identical repeat messages are ignored. Mailbox identities have no sign-in access.
- **Verification** · All 17 threading decisions passed through synthetic MIME, the fetch adapter and PostgreSQL. Checked folded references, changed content under one ID, stripped headers, conflicting hints, case sensitivity, portal isolation and inactive contact access. The staged sample reached one email ticket. See the linked PR for results.
- Email author records are separate from portal members. Stop the local receive command before reverting the routing code. Keep links and receipt history for reconciliation. No external action was taken.
- **Next** · #27 adds the transactional outbox and delivery status for staff email replies.

## 2026-12-13 · [#25](https://github.com/decagondev/freshdesk-lite/issues/25) · Retain inbound events before acknowledging delivery

- The staging receiver verifies the original callback bytes, commits event and job together and keeps one fetch per provider message. A bounded worker retrieves headers and text. Unknown routes do not start work. Untrusted senders, mismatches, unsupported parts and exhausted retries are held.
- **Verification** · Injected a database write failure and verified no acknowledgement or partial receipt. Replayed two event IDs for one message, interrupted the first fetch and resumed with competing workers. A local CLI sample reached ready once. A second run found no eligible job. See the linked PR for results.
- Only the in-process simulator accepts callbacks. Stop the fetch command to pause work and retain queued rows. Keep the additive migration and simulated provider fixtures during rollback. Live verification remains under #87.
- **Next** · #26 connects fetched messages to the threading decision and ticket lifecycle.

## 2026-12-13 · [#24](https://github.com/decagondev/freshdesk-lite/issues/24) · Rehearse two simulated mailbox round trips

- A local provider generates distinct transport and Internet identifiers, retrieves raw headers and tests reply references in two synthetic profiles. Missing or conflicting independent sender evidence blocks automatic routing. The original live domain and mailbox checks are on the same email epic under [#87](https://github.com/decagondev/freshdesk-lite/issues/87).
- **Verification** · Both fixture round trips passed with exact parent IDs including folded references. Checks covered routing and alignment mismatches, conflicting senders, absent evidence, forwarding and conflicting reply addresses. Run npm.cmd run pilot:mail for the raw synthetic exchanges. See the linked PR for results.
- No real domain, mailbox or DNS record was contacted. Revert the simulation code and dependency to remove the local adapter. Keep #87 open.
- **Next** · #25 persists inbound events before acknowledgement and retries failed fetches.

## 2026-12-13 · [#23](https://github.com/decagondev/freshdesk-lite/issues/23) · Rehearse the portal pilot on three browser engines

- The local W1 rehearsal covers four signed-in people in two workspaces from keyboard intake to a closed follow-up. It checks narrow screens, private visibility, claim conflicts and handoff. A separate drill reads 10,000 synthetic tickets with ten concurrent sessions and replays the previous build. See [the retained report](docs/portal-pilot.md).
- **Verification** · Chromium, Firefox and WebKit passed. Inbox p95 was 122 ms and detail p95 42 ms across 100 reads each. Rollback to 83e2f01 and forward reads passed. The separate W0 restore took 760 ms with zero missing rows. BUG-012 was cleared after installing the engines. See the linked PR for results.
- Local staging owner is decagondev. Freeze writes and return to the previous compatible build on a failed check. No local W1 blocker remains. No live deployment or real delivery has been verified.
- **Next** · #24 starts local mailbox feasibility. Keep the real domain and inbox checks open.

## 2026-12-13 · [#22](https://github.com/decagondev/freshdesk-lite/issues/22) · Find a ticket and return to the same queue

- Search accepts an exact reference with or without #, or a literal case-insensitive subject fragment. Counts and paging honour the same query. The URL retains queue, filters and position when opening and returning from a ticket.
- **Verification** · Browser checks use overlapping ticket numbers at North and South, a numeric subject, quotes, markup, wildcard characters, a no-match filter, reset and browser Back. Diagnostics omit search text. See the linked PR for results.
- Search text remains in browser history. Avoid sensitive queries. Revert the search input and query parameter together. No database changes are required.
- **Next** · #23 rehearses the full W1 pilot across browser engines and measures the inbox under load.

## 2026-12-13 · [#21](https://github.com/decagondev/freshdesk-lite/issues/21) · Work a conversation with separate public and private drafts

- The inbox opens a ticket beside requester, source, owner, priority, state and change history. Staff can hand off or choose a permitted transition. Separate forms retain their own text across mode changes and stale versions. A conflict reloads the conversation and requires a second deliberate submission.
- **Verification** · An agent changes three properties, drafts a reply and a note, encounters a concurrent customer update and reviews it. Two Chromium contexts confirm that the note stays private, the original reply survives and only the reply reaches the requester. See the linked PR for results.
- Drafts remain in memory on the open page only. Closed tickets are read-only. Revert the conversation view and staff detail additions together. Existing messages and history remain intact.
- **Next** · #22 adds direct lookup, text matching and return navigation.

## 2026-12-13 · [#20](https://github.com/decagondev/freshdesk-lite/issues/20) · Triage the team inbox and claim a request

- Agents can filter All, Mine and Unassigned by status and priority. Counts and rows use the same database snapshot. A claim includes the version the agent read. A competing claim refreshes the queue and explains the conflict without losing the filters.
- **Verification** · Tested 27 matching requests with identical microsecond timestamps across two pages, role and workspace boundaries and a simultaneous claim from two independent desktop and narrow browser sessions. Only one change was committed. See the linked PR for results.
- The inbox reflects the last refresh. Requests can move up as colleagues work. Revert this read route and its web assets to remove the queues without changing stored assignments.
- **Next** · #21 puts a conversation and its editable properties in one view.

## 2026-12-13 · [#19](https://github.com/decagondev/freshdesk-lite/issues/19) · Read and continue your own requests

- My requests lists the signed-in customer’s tickets in descending reference order. Public messages and status changes appear together. Replies reopen pending or resolved conversations. A closed request offers a linked follow-up. The creation response now exposes only the reference, ID and status.
- **Verification** · Two isolated browser sessions check ownership, private note invisibility, safe plain text, status changes, reopen and immutable history. Service tests page through tied timestamps during another creation and check the public fields. See the linked PR for results.
- Reload a conversation for fresh messages. Revert the portal and projection changes together if needed. The W1 cross-browser pilot is tracked by #23.
- **Next** · #20 adds filtered staff queues and versioned claims.

## 2026-12-13 · [#18](https://github.com/decagondev/freshdesk-lite/issues/18) · Submit a verified support request

- The staged portal now signs customers in with the local mailbox and accepts a subject and message. An interrupted submission keeps the text and reuses its original request key on retry in the same form.
- **Verification** · A narrow Chromium session submits from the keyboard, fixes blank input, drops a committed response, retries and confirms one ticket, one message and a focused confirmation. It signs out at the end. See the linked PR for results.
- Retry protection lasts for the current form. Use the local mailbox only. Revert the web routes and assets together to restore the API-only service.
- **Next** · #19 adds personal history, replies and closed follow-ups.

## 2026-12-13 · [#17](https://github.com/decagondev/freshdesk-lite/issues/17) · Separate staff notes from public conversations

- The requester projection selects only public messages. Staff can record internal notes or answer publicly. A requester reply reopens pending or resolved work and creates a linked follow-up when history is closed.
- **Verification** · Replay each follow-up concurrently and compare public JSON before and after a private change. Verify same-workspace and foreign ownership, response metadata, stale updates and read-only closed history. See the linked PR for results.
- These portal actions produce no outbound delivery. Roll back the reply routes to stop writes while retaining the linked records.
- **Next** · #18 · Deliver the verified portal intake form.

## 2026-12-13 · [#16](https://github.com/decagondev/freshdesk-lite/issues/16) · Protect ownership, priority and lifecycle edits

- Staff can claim, transfer, release and prioritise requests. A locked ticket version prevents stale writes and each change records previous and updated properties.
- **Verification** · Race two staff claims, retry a handoff, exercise all 16 status pairs, and reject inactive, foreign and requester assignments. Verify closed history stays immutable. See the linked PR for results.
- The new property history is additive. Disable the update route or roll back the service to pause edits without discarding history.
- **Next** · #17 · Public replies and staff notes with safe follow-ups.

## 2026-12-13 · [#15](https://github.com/decagondev/freshdesk-lite/issues/15) · Create a ticket and first public message atomically

- Added requester-only intake with per-workspace numbering, command receipts and a first public message. A conflicting retry receives a conflict response.
- **Verification** · Race two identical HTTP submissions. Force a database error during message insertion and check that the ticket, counter, receipt and audit event roll back. Run the complete suite and board audit. See the linked PR for results.
- Revert the API to disable intake. Preserve migration 004 and committed conversations.
- **Next** · #16 · Ownership, priority, lifecycle and concurrent updates.

## 2026-12-13 · [#76](https://github.com/decagondev/freshdesk-lite/issues/76) · Reduce GitHub requests for the journal and board audit

- Use a single paginated REST read of project status and issue state in the local feed. The same mapping now supports ticket checks and board audits.
- **Verification** · After BUG-008, verified #74 as Done, the current active card, every board row and the regenerated site. The regression simulates multiple pages, missing status fields and a deferred issue. See the linked PR for results.
- If GitHub is unavailable, keep the last valid export visible and retry. The live preview does not require a browser token.
- **Next** · #15 · Resume creation of a ticket and first message.

## 2026-12-13 · [#74](https://github.com/decagondev/freshdesk-lite/issues/74) · Keep the open journal in sync with delivery

- The local preview now follows tracked records and GitHub status changes while the tab is open. It keeps filters, focus and expanded cards, and holds the last good snapshot during outages. Ticket closeout also rebuilds the portable snapshot.
- **Verification** · Simulate two ticket transitions, a failed export and recovery in Chromium. Check retained state, conditional requests and a mobile layout. Compare the live endpoint to the current board. See the linked PR for results.
- The preview uses loopback only. Offline archives make no network requests. Fall back to the static export if the live endpoint is unavailable.
- **Next** · #15 · Return to atomic ticket creation after confirming journal refresh.

## 2026-12-13 · [#14](https://github.com/decagondev/freshdesk-lite/issues/14) · Rehearse a tagged staging deployment, restore and rollback

- The W0 drill deployed two pinned builds against fresh databases, compared all table contents and rolled back on the restored additive schema. Both administrators saw only their three workspace members.
- **Verification** · Local restore took 748 ms with zero missing rows. The rehearsal verifies readiness, invalidates restored sessions and checks membership visibility. Run npm run recovery and the complete quality suite. See the linked PR for results.
- No external delivery was configured. The runbook documents snapshot objectives, rollback and remaining production decisions. The website epic passed all four stories and is closed.
- **Next** · #15 · Create a ticket and its first message atomically for a verified requester.

## 2026-12-13 · [#68](https://github.com/decagondev/freshdesk-lite/issues/68) · Add a four-screen gallery and verify all seven journal views

- Added reproducible Playwright screenshots from an isolated invoice workflow. The keyboard viewer links each image to a prototype story. The site opens from disk or the local preview. Main builds retain a private archive.
- **Verification** · Run the capture script, check the public screenshot omits the private note, navigate all seven views offline at three widths, test theme persistence, skip navigation, arrow keys, Escape and focus return. See BUG-007. See the linked PR for results.
- Local only. No application or provider changes. Regenerate the bundle or revert its assets if necessary.
- **Next** · #14 · Exercise staging release, recovery and rollback before portal work.

## 2026-12-13 · [#67](https://github.com/decagondev/freshdesk-lite/issues/67) · Explain test coverage, defect history and service boundaries

- Added quality, bugs and how-it-works pages to the offline journal. The exporter reads golden fixture counts and the actual release, mitigation and module tables. The guide follows an invoice enquiry through the two views.
- **Verification** · Compare the displayed fixture and defect counts with their source files. Test risk filters, defect permalinks, six wave gates and the distinction between a local check and live evidence. See the linked PR for results.
- The site contains project records intended for local readers. Revert this view change and rebuild to restore the previous site.
- **Next** · #68 · Add a verified screenshot gallery and check the full bundle. #14 follows for the product.

## 2026-12-13 · [#66](https://github.com/decagondev/freshdesk-lite/issues/66) · Connect the delivery plan and searchable timeline

- The plan groups linked stories by wave with acceptance, dependency and verification details. The devlog uses dated Markdown entries and preserves what was known at the time.
- **Verification** · Open the static files in Chromium, check the plan count against source, test combined filters, reset, dependency links, browser Back and a specific historical handover. BUG-006 documents corrected test assumptions. See the linked PR for results.
- The export derives status per issue. An open issue can be queued or in progress. Use the board for live assignments. Roll back the static assets and regenerate if needed.
- **Next** · #67 · Connect quality, mitigations and the guide. #14 remains the next product story.

## 2026-12-13 · [#65](https://github.com/decagondev/freshdesk-lite/issues/65) · Launch the local development journal

- Added the website epic and four child stories on the delivery board. The static home page shows the six delivery waves, baseline scope and next open product issue. The export reads issue states or a full local merge history.
- **Verification** · Compare 38 product stories with the source records. Open the site from disk in offline Chromium, verify six progress meters and check desktop and narrow layouts. Fixed the initial focus outline in BUG-004. See the linked PR for results.
- The generated site is private and stays local. Remove the generated snapshot to refresh it or revert the site change. No external publication.
- **Next** · #66 · Connect the plan and development timeline. #14 remains the next product story.

## 2026-12-13 · [#13](https://github.com/decagondev/freshdesk-lite/issues/13) · Trace workspace changes and failures

- Identity writes and their audit records now share a transaction. The administrator feed is workspace-scoped. Response IDs correlate with minimal structured diagnostics that omit message content, addresses and raw URLs.
- **Verification** · Force a rollback after the audit write. Correlate a successful invitation and a failed write with redacted records and check administrator visibility across both workspaces. See the linked PR for results.
- Revert the service build if necessary and retain the additive audit table. The feed contains synthetic staging data.
- **Next** · #14 · Rehearse an isolated staging release, restore and rollback. Track the requested devlog site under a dedicated epic.

## 2026-12-13 · [#12](https://github.com/decagondev/freshdesk-lite/issues/12) · Verify workspace identities and membership changes

- Added one-time sign-in through a simulated mailbox, scoped sessions, member invitations and immediate revocation. No external emails are sent.
- **Verification** · Exercise all three roles in two workspaces, missing versus foreign membership, active-session removal, re-invitation, code expiry, single use, logout and rate limits. BUG-003 records a fixed registration-order defect. See the linked PR for results.
- The staging inbox is local only. Revert the application to disable sign-in while preserving additive tables. Live identity transport remains unverified.
- **Next** · #13 · Add audit events and redacted request diagnostics.

## 2026-12-13 · [#11](https://github.com/decagondev/freshdesk-lite/issues/11) · Bootstrap PostgreSQL staging and service readiness

- Added a TypeScript service and a repeatable Compose bootstrap for two synthetic workspaces. Each migration and seed batch runs in a transaction. Tests use randomly named isolated schemas.
- **Verification** · Run stage twice, then check empty and drifted schema 503s, current schema 200 and build ID, repeat migrations twice and compare seeded identities. Run board and the full check suite. See the linked PR for results.
- Revert the service build if needed. Stop the dedicated container with stage:stop and preserve its volume. No live data is involved.
- **Next** · #12 · Verify sign-in, workspace membership and revocation.

## 2026-12-13 · F06 · Reconcile board history

- [#49](https://github.com/decagondev/freshdesk-lite/issues/49) began as an assigned child of Workspace and operations on branch 49-reconcile-delivery. The earlier baseline went directly to main. No historical PRs were created.
- [B0](https://github.com/decagondev/freshdesk-lite/milestone/7) records research and architecture (#50), planning and project setup (#51), CI and tests (#52), BUG-001 (#53), ticket lifecycle (#54), portal and local launch (#55), inbox (#56), mail decisions (#57), articles and greeting (#58) and the suggestion evaluation (#59). Each has a parent, owner, original commit and evidence.
- Nineteen production stories carry the prior-work label and remaining scope. Seven epics have completed baseline children. All 38 production stories remain open. See BUG-002 and [delivery instructions](AGENTS.md).
- Verification includes the Windows board check, issue and parent audit, positive and negative ticket tests and the full quality suite. The linked PR records the merge evidence. Next production work remains [F01](https://github.com/decagondev/freshdesk-lite/issues/11).

## 2026-12-13 · Remote verification

- [Initial GitHub Actions run](https://github.com/decagondev/freshdesk-lite/actions/runs/49168289274) passed on a clean Ubuntu runner. The runner flagged older action runtimes, so the workflow now uses Node 24 action releases. See BUG-001.
- Confirmed all 38 published story titles, parent IDs, milestone waves, dependency counts, acceptance criteria and verification text against the local plan. Checked 27 local Markdown links.
- A deliberately incorrect candidate failed the evaluation command with exit code 1, including all 13 draft cases. No external provider was called.
- The next production step remains F01.

## 2026-12-13 · Baseline

- Studied Freshdesk, Omni, relevant email standards and provider interfaces. Chose a portal-first modular service and an optional one-mailbox trial. Deferred SLA logic and unrequested channels.
- Created a private repository and [delivery project](https://github.com/users/decagondev/projects/15). Published 10 epics and 38 child stories with six milestones and 47 native dependency links. Project fields reflect planned work.
- Added a loopback lab for requester and agent journeys, an API smoke check, regression suite, two Chromium journeys and synthetic routing and draft fixtures. The lab is deliberately separate from production acceptance.
- Local evidence on Windows with Node 24 includes seven Node tests, 17 routing cases, 13 draft cases and two browser journeys passing. [CI history](https://github.com/decagondev/freshdesk-lite/actions/workflows/quality.yml) records clean-run results by commit.
- [Known gaps and containment](BUGS_AND_MITIGATIONS.md) include selectable roles, volatile storage, simplified matching and manual refresh.

## Entry template

### YYYY-MM-DD · Wave and story · Short outcome

- **Change** · Behaviour delivered and issue or PR link
- **Decision** · Evidence, trade-off and any superseded assumption
- **Verification** · Build, environment, commands, counts and evidence link
- **Defects** · IDs, mitigation and residual risk
- **Next** · Next ready issue, owner, blockers and decision date
