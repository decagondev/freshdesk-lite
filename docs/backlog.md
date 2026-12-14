# Delivery backlog

Generated from [planning data](../planning). GitHub tracks live status. IDs link to issues. See the [roadmap](roadmap.md) for scope and sequencing.

## Epics

- [F](https://github.com/decagondev/freshdesk-lite/issues/1) **Workspace and operations** — A small team can operate a private, recoverable helpdesk and identify failures without reading customer bodies.
- [T](https://github.com/decagondev/freshdesk-lite/issues/2) **Ticket lifecycle** — One history and owner survive edits, reassignment, retries and customer follow-ups.
- [P](https://github.com/decagondev/freshdesk-lite/issues/3) **Customer portal** — Verified customers can request help and follow only their own conversations.
- [I](https://github.com/decagondev/freshdesk-lite/issues/4) **Agent inbox** — Agents can find work, claim it, collaborate privately and send a deliberate public answer.
- [M](https://github.com/decagondev/freshdesk-lite/issues/5) **Email bridge** — One support mailbox turns real mail into tickets and safe, traceable replies.
- [K](https://github.com/decagondev/freshdesk-lite/issues/6) **Knowledge and templates** — Customers can find published guidance and agents can reuse approved wording.
- [A](https://github.com/decagondev/freshdesk-lite/issues/7) **Assisted replies** — Agents can review grounded suggestions or abstentions without giving a model authority to send.
- [R](https://github.com/decagondev/freshdesk-lite/issues/8) **Simple routing** — A lead can test and enable a small set of deterministic creation rules.
- [X](https://github.com/decagondev/freshdesk-lite/issues/9) **Connectors** — Operators can notify Slack and escalate to GitHub with explicit scope and delivery history.
- [C](https://github.com/decagondev/freshdesk-lite/issues/10) **Widget, messaging and voice** — Pilot additional channels against the same timeline while preserving identity and channel boundaries.
- [D](https://github.com/decagondev/freshdesk-lite/issues/64) **Devlog website** — Readers can see what works, what changed, what was verified and what comes next in a separate static site.
- [U](https://github.com/decagondev/freshdesk-lite/issues/104) **Customers and team queues** — Agents recognise a customer and assign a team without giving anyone unintended access.
- [G](https://github.com/decagondev/freshdesk-lite/issues/105) **Configurable ticket workflows** — An administrator can model a support process with fields, states and types shared by intake and resolution.
- [V](https://github.com/decagondev/freshdesk-lite/issues/106) **Views and notifications** — Teams find relevant tickets and get only the updates they need.
- [H](https://github.com/decagondev/freshdesk-lite/issues/107) **Team permissions and bulk work** — Leads control visibility and update many tickets with clear per-item results.
- [E](https://github.com/decagondev/freshdesk-lite/issues/108) **Multiple mailboxes and recipients** — Agents reply from the right mailbox to a reviewed audience with safe history.
- [O](https://github.com/decagondev/freshdesk-lite/issues/109) **File exchange** — Customers and agents can share approved documents with the right audience.
- [N](https://github.com/decagondev/freshdesk-lite/issues/110) **Scheduled work and integration API** — Administrators can schedule reminders and connect scoped clients without duplicate side effects.
- [S](https://github.com/decagondev/freshdesk-lite/issues/111) **Optional service deadlines** — A lead can explain, audit and disable response and resolution clocks.
- [B](https://github.com/decagondev/freshdesk-lite/issues/112) **Feedback and reporting** — Teams can reconcile satisfaction and workload reports with visible ticket history.
- [J](https://github.com/decagondev/freshdesk-lite/issues/113) **Case collaboration and engineering** — Agents coordinate related cases and hand off to engineering without leaking private discussion.
- [L](https://github.com/decagondev/freshdesk-lite/issues/114) **Agent knowledge and productivity** — Agents can reuse internal guidance and reviewed actions while retaining control of public replies.

## B0 · Discovery and working prototype

Retrospective records under the owning epics. Original commits and verification are linked on each issue. Production acceptance is tracked separately.

### [F07](https://github.com/decagondev/freshdesk-lite/issues/50) · Research Freshdesk and design the helpdesk architecture

P1 · M · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires no earlier story

As a project owner, I need a scoped service design to decide which features to build first.

- Compare primary sources and document the portal, email and optional channel trade-offs.
- Define module ownership, visibility, lifecycle, HTTP contracts and release gates.

**Verify** · Inspect the linked sources and compare the lifecycle and role matrix with the proposed journeys.

### [F08](https://github.com/decagondev/freshdesk-lite/issues/51) · Set up GitHub delivery planning and living records

P1 · M · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires no earlier story

As a maintainer, I need linked epics, stories, milestones and logs to track delivery.

- Create the private repository, project, delivery and epic views and six delivery milestones.
- Map the original 38 stories to 10 parents and 47 dependencies, provide templates, a generated backlog and living logs.

**Verify** · Check the initial project against planning data and run node planning/render.js --check.

### [F09](https://github.com/decagondev/freshdesk-lite/issues/52) · Build and run the local test suite and GitHub Actions

P1 · M · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires no earlier story

As a developer, I need reproducible checks for the prototype before proposing production work.

- Exercise HTTP smoke and regression cases, independent browser sessions and a narrow viewport.
- Run the golden sets and browser journeys on Windows and a clean hosted runner with failure traces.

**Verify** · Run npm run check and inspect seven Node tests, two Chromium journeys and both evaluation summaries.

### [F10](https://github.com/decagondev/freshdesk-lite/issues/53) · Fix the GitHub Actions runtime warning (BUG-001)

P1 · S · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires no earlier story

As a maintainer, I need the workflow actions to use a supported runtime.

- Update the checkout, Node setup and artifact upload actions to Node 24 releases.
- Confirm the clean runner finishes without the earlier runtime warning.

**Verify** · Compare the warning on run 49168289274 with successful run 49168415542 and its zero job annotations.

### [T04](https://github.com/decagondev/freshdesk-lite/issues/54) · Prototype ticket creation, ownership and conversation state

P1 · M · Epic [T](https://github.com/decagondev/freshdesk-lite/issues/2) · Requires no earlier story

As a support agent, I need to exercise a full ticket lifecycle with synthetic requests.

- Create an open ticket with its first message, claim it and reject stale agent edits.
- Separate notes from public messages, resolve and reopen on a customer follow-up.

**Verify** · Run smoke and regression tests for role checks, empty input, stale writes, hidden notes and reopening.

### [P03](https://github.com/decagondev/freshdesk-lite/issues/55) · Build and run the loopback customer portal prototype

P1 · M · Epic [P](https://github.com/decagondev/freshdesk-lite/issues/3) · Requires no earlier story

As a requester, I need to submit a synthetic request and see my public timeline.

- Serve a loopback-only page and offer two selectable customer personas.
- Submit, list, read and reply to requests with public messages only.

**Verify** · Start npm start on 127.0.0.1:4173 and check HTTP 200, the two public articles and both browser journeys.

### [I04](https://github.com/decagondev/freshdesk-lite/issues/56) · Prototype inbox queues, claim and private collaboration

P1 · M · Epic [I](https://github.com/decagondev/freshdesk-lite/issues/4) · Requires no earlier story

As an agent, I need to try an inbox and compose replies in context.

- Filter All, Unassigned and Mine and claim an open request.
- Display a conversation with separate note and reply inputs and an explicit resolve action.

**Verify** · Exercise claim, note, public reply and resolution from the agent session and compare the customer session.

### [M08](https://github.com/decagondev/freshdesk-lite/issues/57) · Design the mail pilot and evaluate offline thread decisions

P1 · M · Epic [M](https://github.com/decagondev/freshdesk-lite/issues/5) · Requires no earlier story

As an operator, I need a repeatable threading decision before connecting a mailbox.

- Document domain checks, receipt deduplication, outbound retries, delivery states and rollback.
- Implement a normalised decision function for new, append, reopen, follow-up, review, ignore and duplicate outcomes.

**Verify** · Run npm run eval and verify all 17 thread fixtures including wrong senders and conflicting parents.

### [K05](https://github.com/decagondev/freshdesk-lite/issues/58) · Prototype article browsing and a personalised canned greeting

P1 · M · Epic [K](https://github.com/decagondev/freshdesk-lite/issues/6) · Requires no earlier story

As a support team member, I need to demonstrate self-service and a reusable reply.

- Show only eligible sample articles before request submission.
- Insert a greeting with the customer name and ticket number into the editable public composer.

**Verify** · Run the browser journey for invoice guidance and greeting insertion and inspect the public projection in the HTTP smoke test.

### [A05](https://github.com/decagondev/freshdesk-lite/issues/59) · Prototype reviewed article suggestions and draft evaluations

P1 · M · Epic [A](https://github.com/decagondev/freshdesk-lite/issues/7) · Requires no earlier story

As an agent, I need to evaluate a safe manual draft flow before trying a model.

- Select a single eligible sample article or abstain, excluding private notes from the input.
- Preview and insert an editable suggestion without sending and supply a candidate evaluation interface.

**Verify** · Run 13 draft golden cases and browser tests for insert, abstention and explicit send, then reject a deliberately incorrect candidate.


## W0 · Foundation

Two workspaces pass isolation and recovery checks on a disposable database. Deploy and roll back a staging build.

### [F01](https://github.com/decagondev/freshdesk-lite/issues/11) · Bootstrap the service and database

P0 · M · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires no earlier story

As a developer, I need a reproducible staging skeleton so changes can be exercised from a clean checkout.

- One command migrates Postgres and seeds two isolated demo workspaces with an agent and requester each.
- Readiness fails if schema is behind and reports the build version after migration.

**Verify** · CI builds an empty database, reruns migrations twice and checks both readiness states.

### [F02](https://github.com/decagondev/freshdesk-lite/issues/12) · Bind identity and roles to a workspace

P0 · M · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires [F01](https://github.com/decagondev/freshdesk-lite/issues/11)

As an administrator, I want to invite and remove staff so access follows current membership.

- Verified sign-in resolves server-side requester, agent and admin grants for the selected workspace.
- Revocation takes effect on the next request and accessing a foreign resource returns the same result as missing.

**Verify** · Exercise every role against two workspaces including membership removal during an active session.

### [F03](https://github.com/decagondev/freshdesk-lite/issues/13) · Record activity and diagnose failed requests

P0 · M · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires [F02](https://github.com/decagondev/freshdesk-lite/issues/12)

As an operator, I need to trace changes without exposing message bodies.

- Each write records actor, time, workspace, target, event and correlation ID atomically.
- Only admins can inspect their audit feed and application logs omit content and addresses.

**Verify** · Force rollback and assert no orphan event then correlate a successful change with redacted logs.

### [F04](https://github.com/decagondev/freshdesk-lite/issues/14) · Deploy and restore a staging workspace

P0 · M · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires [F03](https://github.com/decagondev/freshdesk-lite/issues/13)

As an operator, I want a tested recovery path before storing real requests.

- A tagged release deploys with isolated configuration and rolls back to the prior compatible build.
- Restore a backup into an empty environment with outbound sends disabled and record elapsed time and missing records.

**Verify** · Compare seeded counts and visibility before and after restore and document recovery objectives.

### [F06](https://github.com/decagondev/freshdesk-lite/issues/49) · Reconcile delivery history and require ticket-first development

P0 · M · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires no earlier story

As a project owner, I need all work tracked under epics so the board shows an accurate history and current state.

- Reconcile both baseline commits with owned child issues, evidence, board status and linked outstanding scope.
- Make issue-first work, branch and PR linkage, tests and closeout part of repository instructions and checks.

**Verify** · Verify the project, update the living logs and merge the linked PR after CI.


## W1 · Portal pilot

A verified requester and an agent finish a ticket in staging including concurrent edits and private notes. Pass the pilot checklist.

### [T01](https://github.com/decagondev/freshdesk-lite/issues/15) · Create a ticket and first message

P0 · M · Epic [T](https://github.com/decagondev/freshdesk-lite/issues/2) · Requires [F03](https://github.com/decagondev/freshdesk-lite/issues/13)

As a requester, I want a stable reference to my question so I can follow it.

- A valid subject and body create one open unassigned ticket, a workspace number and a public first message in one transaction.
- Repeating the same request key returns the original ticket and conflicting reuse fails.

**Verify** · Submit twice concurrently then fail message insertion and verify no partial ticket.

### [T02](https://github.com/decagondev/freshdesk-lite/issues/16) · Maintain ownership and ticket state

P0 · M · Epic [T](https://github.com/decagondev/freshdesk-lite/issues/2) · Requires [T01](https://github.com/decagondev/freshdesk-lite/issues/15)

As an agent, I need to claim and prioritise work so another agent can see its state.

- Agent can claim, hand off to active staff, change priority and move through the documented lifecycle.
- Version conflicts return the current version without overwriting ownership and inactive assignees are refused.

**Verify** · Race two claims and exercise every legal and forbidden transition.

### [T03](https://github.com/decagondev/freshdesk-lite/issues/17) · Append public replies and internal notes

P0 · M · Epic [T](https://github.com/decagondev/freshdesk-lite/issues/2) · Requires [T02](https://github.com/decagondev/freshdesk-lite/issues/16)

As an agent, I want separate public and private messages so collaboration stays private.

- Notes are staff-only across all projections and never schedule outbound delivery.
- Requester replies reopen pending or resolved tickets and closed history stays immutable with a linked follow-up.

**Verify** · Replay a requester reply twice and verify one public event and no note text in customer JSON.

### [P01](https://github.com/decagondev/freshdesk-lite/issues/18) · Open a request in the portal

P0 · S · Epic [P](https://github.com/decagondev/freshdesk-lite/issues/3) · Requires [T01](https://github.com/decagondev/freshdesk-lite/issues/15)

As a customer, I want an accessible form so I can report a problem.

- Verified users submit subject and text and reach a confirmation with a ticket number.
- Validation preserves input, blocks blank content and prevents duplicate submissions.

**Verify** · Keyboard-submit a valid request then simulate a dropped response and retry.

### [P02](https://github.com/decagondev/freshdesk-lite/issues/19) · Read and continue my requests

P0 · M · Epic [P](https://github.com/decagondev/freshdesk-lite/issues/3) · Requires [P01](https://github.com/decagondev/freshdesk-lite/issues/18), [T03](https://github.com/decagondev/freshdesk-lite/issues/17)

As a customer, I need a list and timeline so I can follow up.

- List and detail show only my tickets and public events in stable order with a reply action.
- A closed ticket offers a linked follow-up and no customer route returns staff-only fields.

**Verify** · Use two browser contexts to check filtering, private notes, reopen and closed follow-up.

### [I01](https://github.com/decagondev/freshdesk-lite/issues/20) · Triage unassigned and owned queues

P0 · M · Epic [I](https://github.com/decagondev/freshdesk-lite/issues/4) · Requires [T02](https://github.com/decagondev/freshdesk-lite/issues/16)

As an agent, I need an ordered inbox so I can pick the next request.

- Mine, Unassigned and All support status and priority filters with updated time and ID tie-break.
- Claiming from a row updates counts and conflicts preserve the losing agent’s filters.

**Verify** · Seed equal timestamps across pages and race two agents on a single row.

### [I02](https://github.com/decagondev/freshdesk-lite/issues/21) · Work a conversation in one view

P0 · M · Epic [I](https://github.com/decagondev/freshdesk-lite/issues/4) · Requires [I01](https://github.com/decagondev/freshdesk-lite/issues/20), [T03](https://github.com/decagondev/freshdesk-lite/issues/17)

As an agent, I want the timeline and properties together so I can answer in context.

- Requester, source, priority, assignee, state and history are readable and editable where permitted.
- Composer always labels recipient or private mode and switching modes never copies a note into a reply.

**Verify** · Post a note then a public reply in separate modes and inspect both sides in browsers.

### [I03](https://github.com/decagondev/freshdesk-lite/issues/22) · Find a ticket and resume triage

P1 · S · Epic [I](https://github.com/decagondev/freshdesk-lite/issues/4) · Requires [I02](https://github.com/decagondev/freshdesk-lite/issues/21)

As an agent, I need direct lookup and stable filters so I can return to work.

- Search matches exact number or subject text within the current workspace and combines with filters.
- Back navigation restores the previous query and a no-match state offers a reset.

**Verify** · Check matching numbers across workspaces, query escaping and browser history.

### [F05](https://github.com/decagondev/freshdesk-lite/issues/23) · Rehearse the portal pilot

P0 · M · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires [P02](https://github.com/decagondev/freshdesk-lite/issues/19), [I02](https://github.com/decagondev/freshdesk-lite/issues/21), [F04](https://github.com/decagondev/freshdesk-lite/issues/14)

As a release lead, I need evidence that a small team can use the service safely.

- Run the complete portal journey on staging including keyboard navigation, narrow screens, isolation and conflicts.
- Record response timings, alert owner, rollback drill and any blockers in the living logs.

**Verify** · Run the W1 gate in docs/quality.md against a fresh build and retain its report.


## W2 · Email pilot

Rehearse the mail matrix in local staging. Real delivery and controlled inbox checks remain under M09.

### [M01](https://github.com/decagondev/freshdesk-lite/issues/24) · Rehearse receiving and sending on a simulated domain

P0 · S · Epic [M](https://github.com/decagondev/freshdesk-lite/issues/5) · Requires [F05](https://github.com/decagondev/freshdesk-lite/issues/23)

As an operator, I need a simulated pilot mailbox to establish mail feasibility.

- Record simulated routing and alignment results for a dedicated test subdomain plus provider identifiers and retrieved headers.
- Confirm how trusted sender evidence is obtained and fail closed to review if unavailable.

**Verify** · Simulate two controlled round trips and compare original raw headers, keeping live verification under M09.

### [M02](https://github.com/decagondev/freshdesk-lite/issues/25) · Accept inbound events durably

P0 · M · Epic [M](https://github.com/decagondev/freshdesk-lite/issues/5) · Requires [M01](https://github.com/decagondev/freshdesk-lite/issues/24)

As an agent, I need inbound mail retained even if processing stalls.

- Verified events are stored once before acknowledgement and unrecognised mailboxes create no tickets.
- A worker fetches headers and text, handles fetch failures and holds unsupported parts for review.

**Verify** · Replay one event and a second event for the same email, interrupt fetch then resume.

### [M03](https://github.com/decagondev/freshdesk-lite/issues/26) · Thread or hold incoming mail

P0 · M · Epic [M](https://github.com/decagondev/freshdesk-lite/issues/5) · Requires [M02](https://github.com/decagondev/freshdesk-lite/issues/25)

As an agent, I need replies attached only when the matching conversation is clear.

- Normalised parent IDs and verified participant checks select exactly one in-scope ticket or create a fresh request.
- Conflicts, unknown reply chains and weak matches enter review and automated messages never start loops.

**Verify** · Run the threading golden set through the real adapter and inspect open, resolved and closed cases.

### [M04](https://github.com/decagondev/freshdesk-lite/issues/27) · Queue and send a public email reply

P0 · M · Epic [M](https://github.com/decagondev/freshdesk-lite/issues/5) · Requires [M01](https://github.com/decagondev/freshdesk-lite/issues/24), [I02](https://github.com/decagondev/freshdesk-lite/issues/21)

As an agent, I want to see whether my reply was accepted without duplicating it.

- Commit a public email message and one outbox row atomically and display queued, accepted or uncertain status.
- Send with stable idempotency and threading headers, persist the actual sent Message-ID and never send internal notes.

**Verify** · Fail after provider acceptance then restart the worker and prove one received email.

### [M05](https://github.com/decagondev/freshdesk-lite/issues/28) · Handle delivery feedback and suppression

P0 · M · Epic [M](https://github.com/decagondev/freshdesk-lite/issues/5) · Requires [M04](https://github.com/decagondev/freshdesk-lite/issues/27)

As an operator, I want bounces and complaints visible so failed addresses stop receiving sends.

- Verified events update per-recipient delivery history and terminal suppression survives late delivered events.
- Both composer and worker block suppressed addresses and explain the next action.

**Verify** · Simulate duplicate, delayed, transient, hard bounce and complaint events in different orders.

### [M06](https://github.com/decagondev/freshdesk-lite/issues/29) · Recover held mail and rehearse cutover

P0 · M · Epic [M](https://github.com/decagondev/freshdesk-lite/issues/5) · Requires [M03](https://github.com/decagondev/freshdesk-lite/issues/26), [M05](https://github.com/decagondev/freshdesk-lite/issues/28)

As an operator, I need a review queue and a switch to pause sends.

- Authorised reviewers can release as new, confirm a valid match or dismiss with an audited reason and no automatic reply.
- Show oldest queued age, failed attempts and suppression totals and verify pause and resume without replaying completed sends.

**Verify** · Run the mail pilot matrix with a worker outage, record proof and rehearse reverting the mailbox route.

### [M07](https://github.com/decagondev/freshdesk-lite/issues/30) · Handle small attachments behind a flag

P2 · M · Epic [M](https://github.com/decagondev/freshdesk-lite/issues/5) · Requires [M06](https://github.com/decagondev/freshdesk-lite/issues/29)

As a customer, I want to share a screenshot without publishing a file URL.

- Allow bounded supported types only after scanning, with short-lived access checked against ticket visibility.
- Failed checks leave a visible placeholder and private attachments inherit note visibility.

**Verify** · Check expiry, oversized and unsupported files, scanner outage and cross-requester isolation.


## W3 · Self-service and assistance

Publish an article, answer with a template and separately qualify the optional draft feature. Keep drafts off if evaluation fails.

### [K01](https://github.com/decagondev/freshdesk-lite/issues/31) · Author and publish guidance

P1 · M · Epic [K](https://github.com/decagondev/freshdesk-lite/issues/6) · Requires [F05](https://github.com/decagondev/freshdesk-lite/issues/23)

As an editor, I want to maintain articles so users see approved instructions.

- Staff draft a revision under a category and folder and an admin publishes or withdraws it.
- Editing a published article creates a draft without changing the public version until approval.

**Verify** · Publish v1, save v2, compare public views and withdraw while a search is active.

### [K02](https://github.com/decagondev/freshdesk-lite/issues/32) · Search articles before submitting

P1 · M · Epic [K](https://github.com/decagondev/freshdesk-lite/issues/6) · Requires [K01](https://github.com/decagondev/freshdesk-lite/issues/31), [P02](https://github.com/decagondev/freshdesk-lite/issues/19)

As a customer, I want relevant guidance while retaining a clear route to support.

- Portal lists public categories and ranks published title and body matches with stable links.
- Empty results offer ticket creation with input preserved and withdrawn content disappears from reads and search.

**Verify** · Run labelled queries in two workspaces and compare top results, no-match and withdrawal.

### [K03](https://github.com/decagondev/freshdesk-lite/issues/33) · Maintain a reply library

P1 · S · Epic [K](https://github.com/decagondev/freshdesk-lite/issues/6) · Requires [I02](https://github.com/decagondev/freshdesk-lite/issues/21)

As a team lead, I want shared replies so common answers stay consistent.

- Agents manage personal snippets and admins manage team snippets with names, folders and permitted placeholders.
- Unknown placeholders fail validation and personal text stays invisible to colleagues.

**Verify** · Exercise create, edit, archive and visibility with two staff accounts.

### [K04](https://github.com/decagondev/freshdesk-lite/issues/34) · Insert an editable canned response

P1 · S · Epic [K](https://github.com/decagondev/freshdesk-lite/issues/6) · Requires [K03](https://github.com/decagondev/freshdesk-lite/issues/33)

As an agent, I want a preview so I can personalise a reply.

- Search accessible snippets, substitute only approved values and insert into the public draft at the cursor.
- Missing values block insertion and no selection or edit can send a reply.

**Verify** · Test punctuation, missing names, repeated tokens and explicit send in the browser.

### [A01](https://github.com/decagondev/freshdesk-lite/issues/35) · Retrieve eligible evidence for a draft

P1 · M · Epic [A](https://github.com/decagondev/freshdesk-lite/issues/7) · Requires [K02](https://github.com/decagondev/freshdesk-lite/issues/32), [M06](https://github.com/decagondev/freshdesk-lite/issues/29)

As an agent, I want suggestions based only on current public guidance.

- Explicit request selects up to three published revisions in the ticket workspace from public text only.
- No match, withdrawn content and restricted topics produce structured abstention with no model call.

**Verify** · Use labelled support questions to measure recall and inspect the exact provider-bound payload.

### [A02](https://github.com/decagondev/freshdesk-lite/issues/36) · Generate a bounded suggestion

P1 · M · Epic [A](https://github.com/decagondev/freshdesk-lite/issues/7) · Requires [A01](https://github.com/decagondev/freshdesk-lite/issues/35)

As an agent, I need a cited draft or a clear reason to write manually.

- A disabled-by-default provider returns text and source IDs under a timeout and per-workspace budget with no tools.
- Reject missing or unrelated citations, unsupported commitments and stale revisions and fall back on provider failure.

**Verify** · Run candidate output against the draft harness and simulate unavailable, malformed and late responses.

### [A03](https://github.com/decagondev/freshdesk-lite/issues/37) · Review, edit or discard a suggestion

P1 · S · Epic [A](https://github.com/decagondev/freshdesk-lite/issues/7) · Requires [A02](https://github.com/decagondev/freshdesk-lite/issues/36), [K04](https://github.com/decagondev/freshdesk-lite/issues/34)

As an agent, I need to compare the draft with its sources before sending.

- Show evidence links, generation label and editable insert alongside discard with no automatic delivery.
- New customer activity or article withdrawal invalidates stale suggestions and actions record minimal audit data.

**Verify** · Verify generation, insertion, editing and discard create no outbox item until the normal send action.

### [A04](https://github.com/decagondev/freshdesk-lite/issues/38) · Qualify or disable draft assistance

P1 · M · Epic [A](https://github.com/decagondev/freshdesk-lite/issues/7) · Requires [A03](https://github.com/decagondev/freshdesk-lite/issues/37)

As a release lead, I want a repeatable decision before exposing suggestions.

- Freeze a held-out set, record versioned simulated model and prompt results and prepare independent scoring with a fail-closed review decision.
- Publish quality, latency and cost results with rollback evidence and leave the flag off on any hard failure.

**Verify** · Run the local AI release protocol in docs/quality.md and compare with canned-only and extraction baselines.


## W4 · Optional routing and connectors

Enable only requested connectors. Demonstrate independent disable, replay safety and removal per integration.

### [R01](https://github.com/decagondev/freshdesk-lite/issues/39) · Preview ordered routing rules

P2 · M · Epic [R](https://github.com/decagondev/freshdesk-lite/issues/8) · Requires [M06](https://github.com/decagondev/freshdesk-lite/issues/29)

As a lead, I want simple creation rules so repeatable triage is consistent.

- Admin can order and disable conditions on mailbox and subject with assignment or priority actions.
- Dry run explains the first match without writing and invalid targets block publication.

**Verify** · Run overlapping, disabled and no-match examples and compare the preview to expected actions.

### [R02](https://github.com/decagondev/freshdesk-lite/issues/40) · Apply routing once on creation

P2 · S · Epic [R](https://github.com/decagondev/freshdesk-lite/issues/8) · Requires [R01](https://github.com/decagondev/freshdesk-lite/issues/39)

As an agent, I want to know why a ticket reached me.

- Record rule version and result once per new ticket and never chain events or send messages.
- Inactive targets leave work unassigned with a reason and disabling rules restores manual triage.

**Verify** · Replay a creation event and confirm manual reassignment is preserved.

### [X01](https://github.com/decagondev/freshdesk-lite/issues/41) · Deliver a minimal integration event

P2 · M · Epic [X](https://github.com/decagondev/freshdesk-lite/issues/9) · Requires [M06](https://github.com/decagondev/freshdesk-lite/issues/29)

As an administrator, I want a controllable connector so retries are traceable.

- Configure an approved destination and emit signed versioned event IDs and ticket references without body or requester fields.
- Bounded retries end in a review queue with audited replay and per-destination pause.

**Verify** · Consumer contract test covers timeout, duplicate delivery, removal and payload minimisation.

### [X02](https://github.com/decagondev/freshdesk-lite/issues/42) · Notify a Slack channel

P2 · S · Epic [X](https://github.com/decagondev/freshdesk-lite/issues/9) · Requires [X01](https://github.com/decagondev/freshdesk-lite/issues/41)

As a lead, I want a short alert when urgent work arrives.

- An opted-in workspace posts a reference, priority and staff-only link to one selected channel.
- Disable stops new dispatch and rejected destinations surface a configuration error.

**Verify** · Use a fake receiver to verify urgent-only filtering and the timeout policy without exposing note text.

### [X03](https://github.com/decagondev/freshdesk-lite/issues/43) · Escalate a ticket to GitHub

P2 · M · Epic [X](https://github.com/decagondev/freshdesk-lite/issues/9) · Requires [X01](https://github.com/decagondev/freshdesk-lite/issues/41)

As an agent, I need a linked engineering issue with a reviewed summary.

- An authorised agent previews an edited summary and confirms a single issue in an approved repository.
- Store the issue URL on the staff timeline and hold uncertain creates for reconciliation before retry.

**Verify** · Mock success, denied installation, ambiguous timeout and repeated clicks and verify one external link.


## W5 · Optional channels

Validate each channel separately with a pilot owner, a fallback path and evidence of demand before expansion.

### [C01](https://github.com/decagondev/freshdesk-lite/issues/44) · Embed articles and an offline form

P2 · M · Epic [C](https://github.com/decagondev/freshdesk-lite/issues/10) · Requires [K02](https://github.com/decagondev/freshdesk-lite/issues/32), [M06](https://github.com/decagondev/freshdesk-lite/issues/29)

As a site owner, I want a small support widget that works when agents are offline.

- An approved origin loads an accessible widget offering public search and verified ticket submission.
- Use the portal as a fallback if embedding fails and do not expose previous requests to anonymous visitors.

**Verify** · Test allowed and unlisted origins, keyboard close, mobile layout and offline submission.

### [C02](https://github.com/decagondev/freshdesk-lite/issues/45) · Pilot live chat handoff

P2 · M · Epic [C](https://github.com/decagondev/freshdesk-lite/issues/10) · Requires [C01](https://github.com/decagondev/freshdesk-lite/issues/44)

As a visitor, I want a conversation that survives reconnects.

- A scoped session maps ordered chat messages to a single ticket with acknowledgement and resume cursor.
- Agent unavailability offers an asynchronous follow-up and ending chat prevents further writes to that session.

**Verify** · Disconnect after send, replay the last event and reconnect from two windows without duplicate messages.

### [C03](https://github.com/decagondev/freshdesk-lite/issues/46) · Pilot one messaging adapter

P2 · M · Epic [C](https://github.com/decagondev/freshdesk-lite/issues/10) · Requires [M06](https://github.com/decagondev/freshdesk-lite/issues/29)

As an agent, I want to answer opted-in messaging customers in their original channel.

- Deduplicate provider IDs and keep verified channel identity separate from email identity.
- Show send eligibility, reject unsupported outbound templates or expired windows and honour opt-out.

**Verify** · Use a simulated clock at the provider window boundary plus duplicate and opted-out fixtures.

### [C04](https://github.com/decagondev/freshdesk-lite/issues/47) · Log a call or callback request

P2 · S · Epic [C](https://github.com/decagondev/freshdesk-lite/issues/10) · Requires [M06](https://github.com/decagondev/freshdesk-lite/issues/29)

As an agent, I want a ticket trail for phone enquiries.

- Capture a manual call outcome, optional callback and customer-confirmed reference with a private summary.
- No recording or automatic contact merging and an unknown caller can start an unlinked request.

**Verify** · Test shared phone numbers, repeated submissions and requester-visible history.

### [C05](https://github.com/decagondev/freshdesk-lite/issues/48) · Trial a provider call event

P2 · M · Epic [C](https://github.com/decagondev/freshdesk-lite/issues/10) · Requires [C04](https://github.com/decagondev/freshdesk-lite/issues/47)

As an operator, I need missed calls routed for review if call volume justifies it.

- An opted-in adapter associates a provider call ID with one callback task and explicit staff confirmation.
- Ignore audio and transcript fields and disabling ingestion preserves existing work.

**Verify** · Replay out-of-order ringing, missed and completed events and verify one final outcome.


## W6 · Post-MVP · Configurable desk

Run two independent workspace configurations through intake, team assignment, resolution and reopening. Confirm isolation, existing defaults and notification counts.

### [U01](https://github.com/decagondev/freshdesk-lite/issues/115) · Create contact records independent of sign-in

P1 · M · Epic [U](https://github.com/decagondev/freshdesk-lite/issues/104) · Requires [C02](https://github.com/decagondev/freshdesk-lite/issues/45), [C03](https://github.com/decagondev/freshdesk-lite/issues/46), [C05](https://github.com/decagondev/freshdesk-lite/issues/48), [A04](https://github.com/decagondev/freshdesk-lite/issues/38), [R02](https://github.com/decagondev/freshdesk-lite/issues/40), [X02](https://github.com/decagondev/freshdesk-lite/issues/42), [X03](https://github.com/decagondev/freshdesk-lite/issues/43)

As an agent, I need to recognise people who have never signed in.

- Maintain workspace contacts with names, verified channels and optional member links.
- Preserve existing authors and never create a login from an inbound message.

**Verify** · Backfill synthetic authors twice and check overlapping addresses in two workspaces.

### [U02](https://github.com/decagondev/freshdesk-lite/issues/116) · Link a verified contact to a requester

P1 · M · Epic [U](https://github.com/decagondev/freshdesk-lite/issues/104) · Requires [U01](https://github.com/decagondev/freshdesk-lite/issues/115)

As an administrator, I want to resolve a contact match deliberately.

- Preview ambiguous matches and require explicit confirmation and verified membership.
- Record who linked or unlinked a contact without changing historical authors or portal ownership.

**Verify** · Test shared addresses, revoked membership, mistaken links and reversal.

### [U03](https://github.com/decagondev/freshdesk-lite/issues/117) · Associate contacts and cases with companies

P1 · S · Epic [U](https://github.com/decagondev/freshdesk-lite/issues/104) · Requires [U01](https://github.com/decagondev/freshdesk-lite/issues/115)

As an agent, I want company context when handling a case.

- Manage workspace companies and link a contact and its ticket to an organisation.
- Keep the original ticket association when a contact moves unless staff change it explicitly.

**Verify** · Move a contact and compare old and new cases including an unauthorised portal read.

### [U04](https://github.com/decagondev/freshdesk-lite/issues/118) · Show customer and company history

P1 · S · Epic [U](https://github.com/decagondev/freshdesk-lite/issues/104) · Requires [U03](https://github.com/decagondev/freshdesk-lite/issues/117), [U02](https://github.com/decagondev/freshdesk-lite/issues/116)

As an agent, I need recent context without leaving the conversation.

- Show permitted recent cases, status and links for the customer and company using stable paging.
- Filter access before counts and never add company history to requester views.

**Verify** · Compare staff and requester sessions across two companies and two workspaces.

### [U05](https://github.com/decagondev/freshdesk-lite/issues/119) · Manage support groups and leads

P1 · M · Epic [U](https://github.com/decagondev/freshdesk-lite/issues/104) · Requires [U01](https://github.com/decagondev/freshdesk-lite/issues/115)

As an administrator, I want named teams that survive staffing changes.

- Create, rename and retire groups and maintain active staff members and leads.
- Block foreign or inactive members and preserve historical group labels.

**Verify** · Exercise membership changes, stale saves, retirement and reactivation.

### [U06](https://github.com/decagondev/freshdesk-lite/issues/120) · Assign requests to a group or member

P1 · M · Epic [U](https://github.com/decagondev/freshdesk-lite/issues/104) · Requires [U05](https://github.com/decagondev/freshdesk-lite/issues/119)

As a dispatcher, I want to hand work to the right team.

- Support a group with no owner or an eligible individual owner in one versioned change.
- A transfer clears incompatible ownership and records the previous assignment.

**Verify** · Race two transfers and check history, inactive members and unassigned fallback.

### [U07](https://github.com/decagondev/freshdesk-lite/issues/121) · Work a shared team queue

P1 · S · Epic [U](https://github.com/decagondev/freshdesk-lite/issues/104) · Requires [U06](https://github.com/decagondev/freshdesk-lite/issues/120)

As an agent, I want to see and claim unowned team requests.

- Provide team, unassigned and personal filters with stable pagination and counts.
- A claim has a single winner and returns the agent to the original queue.

**Verify** · Use two browsers to claim one case then transfer it and reconcile both queue counts.

### [G01](https://github.com/decagondev/freshdesk-lite/issues/122) · Map custom statuses to lifecycle states

P1 · M · Epic [G](https://github.com/decagondev/freshdesk-lite/issues/105) · Requires [U01](https://github.com/decagondev/freshdesk-lite/issues/115)

As an administrator, I need distinct waiting reasons while retaining safe transitions.

- Define versioned labels and stable keys mapped to open, pending, resolved or closed.
- Existing states remain defaults and retired labels stay readable on historical changes.

**Verify** · Rename two waiting states then replay reopen, resolution and closed follow-up journeys.

### [G02](https://github.com/decagondev/freshdesk-lite/issues/123) · Define ticket types and form layouts

P1 · S · Epic [G](https://github.com/decagondev/freshdesk-lite/issues/105) · Requires [G01](https://github.com/decagondev/freshdesk-lite/issues/122)

As an administrator, I want a different intake form per request type.

- Create ordered workspace types and publish a default form configuration.
- Reject invalid defaults and retire a type without breaking existing cases.

**Verify** · Publish different defaults in two workspaces and reopen a ticket with an archived type.

### [G03](https://github.com/decagondev/freshdesk-lite/issues/124) · Configure typed ticket fields

P1 · M · Epic [G](https://github.com/decagondev/freshdesk-lite/issues/105) · Requires [G02](https://github.com/decagondev/freshdesk-lite/issues/123)

As an administrator, I want to collect consistent answers.

- Create stable text, number, date, checkbox and single-choice definitions with visibility and ordering.
- Validate ranges, option identifiers and incompatible changes against existing values.

**Verify** · Run a type matrix including false, zero, invalid dates, renamed choices and archived fields.

### [G04](https://github.com/decagondev/freshdesk-lite/issues/125) · Edit validated answers on tickets

P1 · M · Epic [G](https://github.com/decagondev/freshdesk-lite/issues/105) · Requires [G03](https://github.com/decagondev/freshdesk-lite/issues/124)

As an agent, I need to classify work in the inbox.

- Use a shared schema validator on create and update and keep an audited version of the answers.
- Reject unknown keys and preserve unrelated answers on concurrent edits.

**Verify** · Test stale edits, schema changes and two workspaces using identical field names.

### [G05](https://github.com/decagondev/freshdesk-lite/issues/126) · Require completion fields on resolution

P1 · M · Epic [G](https://github.com/decagondev/freshdesk-lite/issues/105) · Requires [G04](https://github.com/decagondev/freshdesk-lite/issues/125), [G01](https://github.com/decagondev/freshdesk-lite/issues/122)

As a team lead, I want consistent resolution records.

- Configure required answers by type and target state and explain missing answers beside the field.
- Enforce the same requirement on every state-changing command and leave failed changes atomic.

**Verify** · Attempt resolution with absent, false, retired and valid answers and check the event ledger.

### [G06](https://github.com/decagondev/freshdesk-lite/issues/127) · Render customer-visible portal fields

P1 · S · Epic [G](https://github.com/decagondev/freshdesk-lite/issues/105) · Requires [G04](https://github.com/decagondev/freshdesk-lite/issues/125)

As a requester, I want to submit the information support needs.

- Render the selected type and published public fields with accessible labels and preserved answers.
- Reject hidden fields on submission and return only permitted values on reads.

**Verify** · Submit by keyboard and phone layout, tamper with a staff field and revise a form during entry.

### [V01](https://github.com/decagondev/freshdesk-lite/issues/128) · Apply and remove tags

P1 · S · Epic [V](https://github.com/decagondev/freshdesk-lite/issues/106) · Requires [G04](https://github.com/decagondev/freshdesk-lite/issues/125)

As an agent, I need consistent labels for related work.

- Add bounded workspace tags with normalised matching and original display spelling.
- Deduplicate equivalent labels and audit additions and removals.

**Verify** · Exercise case variants, concurrent removal and identical tags in separate workspaces.

### [V02](https://github.com/decagondev/freshdesk-lite/issues/129) · Filter and save inbox views

P1 · S · Epic [V](https://github.com/decagondev/freshdesk-lite/issues/106) · Requires [U07](https://github.com/decagondev/freshdesk-lite/issues/121), [V01](https://github.com/decagondev/freshdesk-lite/issues/128), [G01](https://github.com/decagondev/freshdesk-lite/issues/122)

As an agent, I want to return to a precise queue.

- Combine group, status, type, tag and priority filters and save named personal views.
- Revalidate saved references on each read and show retired filters without silently broadening results.

**Verify** · Restore a bookmarked query, revoke membership and verify scoped counts and stable pagination.

### [V03](https://github.com/decagondev/freshdesk-lite/issues/130) · Notify customers of public changes

P1 · M · Epic [V](https://github.com/decagondev/freshdesk-lite/issues/106) · Requires [U06](https://github.com/decagondev/freshdesk-lite/issues/120), [G01](https://github.com/decagondev/freshdesk-lite/issues/122)

As a requester, I want confirmation of receipt, reply and resolution.

- Define one event per public action and render customer-safe notifications through the simulated outbox.
- Suppress duplicates with existing replies and exclude private notes and recipient-suppressed addresses.

**Verify** · Replay each action and compare the recipient and exact message count with a golden matrix.

### [V04](https://github.com/decagondev/freshdesk-lite/issues/131) · Notify staff about assignments and replies

P1 · S · Epic [V](https://github.com/decagondev/freshdesk-lite/issues/106) · Requires [V03](https://github.com/decagondev/freshdesk-lite/issues/130), [U07](https://github.com/decagondev/freshdesk-lite/issues/121)

As an agent, I want to know when a case needs me.

- Offer opt-in notifications for assignment and new customer replies with an authorised staff link.
- Recheck membership and preferences at dispatch and exclude bodies from alerts.

**Verify** · Queue a notification then transfer, deactivate or opt out before dispatch.

### [V05](https://github.com/decagondev/freshdesk-lite/issues/132) · Rehearse two configurable desks

P1 · M · Epic [V](https://github.com/decagondev/freshdesk-lite/issues/106) · Requires [U04](https://github.com/decagondev/freshdesk-lite/issues/118), [G05](https://github.com/decagondev/freshdesk-lite/issues/126), [G06](https://github.com/decagondev/freshdesk-lite/issues/127), [V02](https://github.com/decagondev/freshdesk-lite/issues/129), [V04](https://github.com/decagondev/freshdesk-lite/issues/131)

As a release lead, I want proof generic configuration preserves current behaviour.

- Exercise a product form and a severity form through intake, queue, claim, resolution and reopening.
- Revert each to default configuration without losing history or sending additional notifications.

**Verify** · Run browser journeys, isolation matrix, queue load comparison and restore drill with synthetic tenants.


## W7 · Post-MVP · Correspondence and integrations

Replay mail, files, delayed work and service calls under restricted access. Recover from an outage without duplicate delivery or stale writes.

### [H01](https://github.com/decagondev/freshdesk-lite/issues/133) · Define group-restricted staff roles

P1 · M · Epic [H](https://github.com/decagondev/freshdesk-lite/issues/107) · Requires [V05](https://github.com/decagondev/freshdesk-lite/issues/132)

As an administrator, I want access limited to assigned teams.

- Offer a restricted agent and a scoped lead with explicit capabilities, keeping existing roles unchanged by default.
- Deny unassigned and out-of-group work unless an explicit capability permits it.

**Verify** · Run an actor by group by ownership matrix including removed membership.

### [H02](https://github.com/decagondev/freshdesk-lite/issues/134) · Enforce visibility across staff surfaces

P1 · M · Epic [H](https://github.com/decagondev/freshdesk-lite/issues/107) · Requires [H01](https://github.com/decagondev/freshdesk-lite/issues/133)

As a team lead, I need consistent visibility everywhere.

- Apply a shared policy to search, counts, history, direct reads, writes, exports and draft evidence.
- Prevent indirect disclosure through links, grants and queued notifications after revocation.

**Verify** · Exercise the same forbidden ticket through every surface before and after membership removal.

### [H03](https://github.com/decagondev/freshdesk-lite/issues/135) · Publish dependent field choices

P1 · M · Epic [H](https://github.com/decagondev/freshdesk-lite/issues/107) · Requires [H02](https://github.com/decagondev/freshdesk-lite/issues/134), [G06](https://github.com/decagondev/freshdesk-lite/issues/127)

As an administrator, I want product, module and area choices to stay consistent.

- Support up to three levels with stable option references on agent and portal forms.
- Clear invalid descendants, reject cycles and preserve retired answers on historical views.

**Verify** · Change the parent while editing, test a stale portal and check cross-type validation.

### [H04](https://github.com/decagondev/freshdesk-lite/issues/136) · Filter queues by configured answers

P1 · S · Epic [H](https://github.com/decagondev/freshdesk-lite/issues/107) · Requires [H03](https://github.com/decagondev/freshdesk-lite/issues/135), [V02](https://github.com/decagondev/freshdesk-lite/issues/129)

As an agent, I want saved views based on my workflow.

- Index approved field choices and support typed filtering with current access rules.
- Retired or inaccessible definitions cannot expand results or expose hidden data.

**Verify** · Compare filtered results to a reference set at pilot scale and after field retirement.

### [H05](https://github.com/decagondev/freshdesk-lite/issues/137) · Preview bulk assignment, tagging and closure

P1 · S · Epic [H](https://github.com/decagondev/freshdesk-lite/issues/107) · Requires [H04](https://github.com/decagondev/freshdesk-lite/issues/136), [G05](https://github.com/decagondev/freshdesk-lite/issues/126)

As a supervisor, I want to review batch changes before committing.

- Select a bounded set of IDs and versions and preview eligibility and expected effects per row.
- Preview performs no writes and never returns inaccessible subject text.

**Verify** · Preview a mixture of closed, stale, unavailable and eligible rows and compare counts.

### [H06](https://github.com/decagondev/freshdesk-lite/issues/138) · Commit a reviewed batch safely

P1 · M · Epic [H](https://github.com/decagondev/freshdesk-lite/issues/107) · Requires [H05](https://github.com/decagondev/freshdesk-lite/issues/137)

As a supervisor, I want a recoverable result for each selected item.

- Recheck permissions, resolution requirements and versions per item using normal commands.
- Return partial failures with reasons and replay successful items without repeated alerts.

**Verify** · Interrupt a batch, revoke one permission and retry the same request twice.

### [E01](https://github.com/decagondev/freshdesk-lite/issues/139) · Configure multiple mailbox identities

P1 · M · Epic [E](https://github.com/decagondev/freshdesk-lite/issues/108) · Requires [H02](https://github.com/decagondev/freshdesk-lite/issues/134)

As an administrator, I want distinct receiving addresses per workspace.

- Register simulated mailbox identities and aliases with a default group and permitted sender.
- Reject conflicting aliases and preserve the original mailbox on existing conversations.

**Verify** · Try overlapping aliases and remove a default group during intake in two workspaces.

### [E02](https://github.com/decagondev/freshdesk-lite/issues/140) · Route replies through the receiving mailbox

P1 · M · Epic [E](https://github.com/decagondev/freshdesk-lite/issues/108) · Requires [E01](https://github.com/decagondev/freshdesk-lite/issues/139)

As an agent, I want the customer to recognise our reply address.

- Persist mailbox identity through threading, reassignment, reply composition and dispatch.
- Disabling a mailbox holds queued work instead of silently switching sender.

**Verify** · Send identical subject and sender fixtures to two mailboxes, replay and compare outbound headers.

### [E03](https://github.com/decagondev/freshdesk-lite/issues/141) · Record incoming conversation participants

P1 · M · Epic [E](https://github.com/decagondev/freshdesk-lite/issues/108) · Requires [E02](https://github.com/decagondev/freshdesk-lite/issues/140)

As an agent, I want to see who was copied on each message.

- Store bounded and normalised To and CC participants per message and display them to staff.
- Remove aliases and duplicates without granting portal access or treating a copied sender as the requester.

**Verify** · Parse mixed-case addresses, aliases, missing headers and an unverified reply from a copied sender.

### [E04](https://github.com/decagondev/freshdesk-lite/issues/142) · Review CC recipients before sending

P1 · M · Epic [E](https://github.com/decagondev/freshdesk-lite/issues/108) · Requires [E03](https://github.com/decagondev/freshdesk-lite/issues/141)

As an agent, I need to add or remove recipients explicitly.

- Preview the final audience, require deliberate confirmation and preserve one immutable send snapshot.
- Apply suppression per recipient and prevent private notes, hidden recipients and removed addresses from leaking.

**Verify** · Replay after partial provider acceptance and assert one eligible delivery per intended recipient.

### [E05](https://github.com/decagondev/freshdesk-lite/issues/143) · Render safe formatted replies and quotations

P1 · M · Epic [E](https://github.com/decagondev/freshdesk-lite/issues/108) · Requires [E04](https://github.com/decagondev/freshdesk-lite/issues/142)

As an agent, I want readable messages with appropriate context.

- Produce plain and constrained HTML variants from the approved reply and eligible public history.
- Exclude private content, active markup and prior material unavailable to a new recipient.

**Verify** · Compare MIME fixtures with malicious markup, changed recipients and internal note markers.

### [E06](https://github.com/decagondev/freshdesk-lite/issues/144) · Limit automatic replies and repeated intake

P1 · S · Epic [E](https://github.com/decagondev/freshdesk-lite/issues/108) · Requires [E02](https://github.com/decagondev/freshdesk-lite/issues/140)

As an operator, I need busy mailboxes to recover from bursts.

- Detect automatic mail, non-delivery reports and repeated sender activity per mailbox.
- Hold ambiguous mail for review and prevent acknowledgement loops or cross-tenant throttling.

**Verify** · Replay vacation responses and a burst from one sender, advance a fake clock and recover normal receipt.

### [O01](https://github.com/decagondev/freshdesk-lite/issues/145) · Stage documents in private object storage

P1 · M · Epic [O](https://github.com/decagondev/freshdesk-lite/issues/109) · Requires [H02](https://github.com/decagondev/freshdesk-lite/issues/134)

As an operator, I want files isolated from application records.

- Store synthetic objects behind a private adapter with workspace ownership, integrity digest, size limit and expiry.
- Incomplete uploads cannot be downloaded and cleanup preserves referenced objects.

**Verify** · Simulate interrupted upload, incorrect hash, retries and object expiry.

### [O02](https://github.com/decagondev/freshdesk-lite/issues/146) · Quarantine and screen selected file formats

P1 · M · Epic [O](https://github.com/decagondev/freshdesk-lite/issues/109) · Requires [O01](https://github.com/decagondev/freshdesk-lite/issues/145)

As an administrator, I want predictable file acceptance.

- Allow explicitly configured document and image types after content and size checks and simulated screening.
- Unknown, mismatched or unscanned objects stay unavailable with a reviewable reason.

**Verify** · Run clean, rejected, mislabeled, oversized and unavailable-screening fixtures.

### [O03](https://github.com/decagondev/freshdesk-lite/issues/147) · Attach and retrieve portal documents

P1 · M · Epic [O](https://github.com/decagondev/freshdesk-lite/issues/109) · Requires [O02](https://github.com/decagondev/freshdesk-lite/issues/146)

As a requester, I want to share relevant files with support.

- Associate multiple eligible files with a portal message and issue short-lived access grants.
- Recheck ownership, team membership and note visibility on download and retry.

**Verify** · Test expired grants, moved tickets, copied URLs, removed staff and private attachments.

### [O04](https://github.com/decagondev/freshdesk-lite/issues/148) · Exchange attachments through simulated mail

P1 · M · Epic [O](https://github.com/decagondev/freshdesk-lite/issues/109) · Requires [O03](https://github.com/decagondev/freshdesk-lite/issues/147), [E04](https://github.com/decagondev/freshdesk-lite/issues/142)

As an agent, I need inbound files and deliberate outgoing attachments.

- Link incoming MIME parts to messages and preview the screened files and recipients for outbound delivery.
- Enforce total encoded size and never include quarantined or private objects in public messages.

**Verify** · Exercise multipart fixtures, duplicate events, a changed audience and a screening outage.

### [N01](https://github.com/decagondev/freshdesk-lite/issues/149) · Lease delayed ticket actions

P1 · M · Epic [N](https://github.com/decagondev/freshdesk-lite/issues/110) · Requires [H02](https://github.com/decagondev/freshdesk-lite/issues/134), [V04](https://github.com/decagondev/freshdesk-lite/issues/131)

As an operator, I need scheduled work to survive restarts.

- Persist due times, operation keys, leases, bounded attempts and a manual pause.
- A second worker cannot repeat the same effect and obsolete ticket versions cancel safely.

**Verify** · Race two workers, crash one after acceptance and resume with a controlled clock.

### [N02](https://github.com/decagondev/freshdesk-lite/issues/150) · Schedule waiting reminders and auto-close

P1 · S · Epic [N](https://github.com/decagondev/freshdesk-lite/issues/110) · Requires [N01](https://github.com/decagondev/freshdesk-lite/issues/149)

As a team lead, I want configurable follow-up without running a full clock policy.

- Let an admin preview intervals and enable reminders or automatic closure independently.
- Recheck status and latest customer activity before acting and record the rule revision.

**Verify** · Advance over a weekend, reply just before execution, disable a rule and replay the job.

### [N03](https://github.com/decagondev/freshdesk-lite/issues/151) · Manage scoped service identities

P1 · M · Epic [N](https://github.com/decagondev/freshdesk-lite/issues/110) · Requires [H02](https://github.com/decagondev/freshdesk-lite/issues/134)

As an administrator, I want integrations with separate read, note and reply permissions.

- Issue expiring workspace-scoped credentials with one-time display, rotation, revocation and usage metadata.
- Protect secrets from storage in plain text, logs, UI lists and audit payloads.

**Verify** · Exercise expired, rotated, revoked and insufficiently scoped synthetic clients across two workspaces.

### [N04](https://github.com/decagondev/freshdesk-lite/issues/152) · Read changes and reference data incrementally

P1 · M · Epic [N](https://github.com/decagondev/freshdesk-lite/issues/110) · Requires [N03](https://github.com/decagondev/freshdesk-lite/issues/151), [H04](https://github.com/decagondev/freshdesk-lite/issues/136), [O03](https://github.com/decagondev/freshdesk-lite/issues/147)

As an integration developer, I want reliable paged reads.

- Document ticket, conversation, contact, company, group, user, field and published article endpoints and scoped file access.
- Use stable cursors, change identifiers, bounded pages and explicit deletion or visibility changes.

**Verify** · Resume with equal timestamps and concurrent updates, then verify no missing changes or private files.

### [N05](https://github.com/decagondev/freshdesk-lite/issues/153) · Authorise note and reply commands separately

P1 · M · Epic [N](https://github.com/decagondev/freshdesk-lite/issues/110) · Requires [N04](https://github.com/decagondev/freshdesk-lite/issues/152), [E04](https://github.com/decagondev/freshdesk-lite/issues/142)

As an integration developer, I need safe write-back without a staff browser.

- Use separate note and public reply scopes, explicit staff approval for delivery and normal version checks.
- Bind approval to ticket, text, audience and version and return one result on replay.

**Verify** · Test changed payload, stale permission, lost response and denial of an unreviewed public reply.

### [N06](https://github.com/decagondev/freshdesk-lite/issues/154) · Expose signed change subscriptions

P1 · M · Epic [N](https://github.com/decagondev/freshdesk-lite/issues/110) · Requires [N03](https://github.com/decagondev/freshdesk-lite/issues/151), [X01](https://github.com/decagondev/freshdesk-lite/issues/41)

As an integration developer, I want to resume work after a receiver outage.

- Extend event delivery with scoped subscriptions, versioned references, replay and a documented receiver contract.
- Pause and revocation prevent pending sends and subscriptions never expose message bodies.

**Verify** · Use a simulated receiver to test signature rotation, redelivery, removal and reconciliation.

### [N07](https://github.com/decagondev/freshdesk-lite/issues/155) · Rehearse cross-channel operations

P1 · M · Epic [N](https://github.com/decagondev/freshdesk-lite/issues/110) · Requires [H06](https://github.com/decagondev/freshdesk-lite/issues/138), [E05](https://github.com/decagondev/freshdesk-lite/issues/143), [E06](https://github.com/decagondev/freshdesk-lite/issues/144), [O04](https://github.com/decagondev/freshdesk-lite/issues/148), [N02](https://github.com/decagondev/freshdesk-lite/issues/150), [N05](https://github.com/decagondev/freshdesk-lite/issues/153), [N06](https://github.com/decagondev/freshdesk-lite/issues/154)

As a release lead, I need evidence that operations survive failures together.

- Run an end-to-end mail and portal exchange with files, a service reader, a delayed rule and restricted staff.
- Disable adapters and recover retries without widening access, leaking private data or duplicating delivery.

**Verify** · Restore a synthetic snapshot, compare object hashes and event counts, then repeat all role and latency checks.


## W8 · Post-MVP · Optional specialist tools

Verify each optional module independently and together. Reconcile clocks, feedback and reports, prevent visibility changes and disable all modules without losing the ordinary desk.

### [S01](https://github.com/decagondev/freshdesk-lite/issues/156) · Define opt-in business calendars

P2 · M · Epic [S](https://github.com/decagondev/freshdesk-lite/issues/111) · Requires [N07](https://github.com/decagondev/freshdesk-lite/issues/155)

As an administrator, I want support hours defined in local time.

- Version weekly shifts, time zones and holiday exceptions with deterministic previews.
- Reject invalid overlap and keep the feature off until configured.

**Verify** · Run a calendar golden set with spring and autumn clock changes, holidays and overnight spans.

### [S02](https://github.com/decagondev/freshdesk-lite/issues/157) · Configure service targets and precedence

P2 · M · Epic [S](https://github.com/decagondev/freshdesk-lite/issues/111) · Requires [S01](https://github.com/decagondev/freshdesk-lite/issues/156)

As a service lead, I want clear targets by priority and company.

- Set first reply, subsequent reply and resolution targets with explicit default and override order.
- Dry-run policy selection and pin the applied revision to each calculated interval.

**Verify** · Compare overlapping policies, missing companies, priority changes and a disabled policy.

### [S03](https://github.com/decagondev/freshdesk-lite/issues/158) · Calculate initial and subsequent response times

P2 · M · Epic [S](https://github.com/decagondev/freshdesk-lite/issues/111) · Requires [S02](https://github.com/decagondev/freshdesk-lite/issues/157)

As an agent, I want to see when a customer needs an answer.

- Derive clocks from public conversation events using a replayable time source.
- Private notes and automated receipts cannot meet targets and repeated customer posts cannot extend a deadline silently.

**Verify** · Replay labelled sequences including multiple replies, edits and duplicate events.

### [S04](https://github.com/decagondev/freshdesk-lite/issues/159) · Pause and resume resolution clocks

P2 · M · Epic [S](https://github.com/decagondev/freshdesk-lite/issues/111) · Requires [S03](https://github.com/decagondev/freshdesk-lite/issues/158)

As an agent, I need waiting time reflected in the due date.

- Associate pause rules with configured statuses and define reopen and follow-up behaviour.
- Preserve elapsed working time and show a breakdown of counted and excluded intervals.

**Verify** · Check Friday afternoon intake, two waiting states, reopening and a holiday with hand-calculated deadlines.

### [S05](https://github.com/decagondev/freshdesk-lite/issues/160) · Show due and overdue queues

P2 · S · Epic [S](https://github.com/decagondev/freshdesk-lite/issues/111) · Requires [S04](https://github.com/decagondev/freshdesk-lite/issues/159)

As a supervisor, I want to prioritise cases nearing their target.

- Expose deadlines, paused state and explanatory history in queue, ticket and saved view filters.
- Hidden teams remain outside counts and disabling clocks removes due indicators.

**Verify** · Compare a controlled queue across time zones, pauses and role changes.

### [S06](https://github.com/decagondev/freshdesk-lite/issues/161) · Warn and escalate once per deadline

P2 · M · Epic [S](https://github.com/decagondev/freshdesk-lite/issues/111) · Requires [S05](https://github.com/decagondev/freshdesk-lite/issues/160)

As a team lead, I want a warning before a missed target.

- Schedule configurable warnings and a single escalation to an eligible group lead per deadline revision.
- Cancel stale jobs after a reply, owner change or disable and retain an audit trail.

**Verify** · Replay simultaneous workers at the threshold and verify no duplicate or obsolete alert.

### [S07](https://github.com/decagondev/freshdesk-lite/issues/162) · Qualify optional service clocks

P2 · M · Epic [S](https://github.com/decagondev/freshdesk-lite/issues/111) · Requires [S06](https://github.com/decagondev/freshdesk-lite/issues/161)

As a release lead, I want confidence in calculated deadlines before notifications.

- Compare a shadow calculation against independently labelled event timelines with delivery disabled.
- Expose discrepancies and a kill switch that preserves ticket work and historical evidence.

**Verify** · Run clock and recovery suites with policy edits, worker restarts and daily load peaks.

### [B01](https://github.com/decagondev/freshdesk-lite/issues/163) · Invite satisfaction feedback

P2 · M · Epic [B](https://github.com/decagondev/freshdesk-lite/issues/112) · Requires [N07](https://github.com/decagondev/freshdesk-lite/issues/155)

As a requester, I want to rate a resolved request voluntarily.

- Enable one expiring survey invitation per eligible resolution with a score and optional comment.
- No public ticket details appear through the invitation and duplicate submissions are idempotent.

**Verify** · Test expiry, reopening, simultaneous submissions, disabled surveys and invalid scores.

### [B02](https://github.com/decagondev/freshdesk-lite/issues/164) · Protect and retrieve feedback

P2 · S · Epic [B](https://github.com/decagondev/freshdesk-lite/issues/112) · Requires [B01](https://github.com/decagondev/freshdesk-lite/issues/163)

As a supervisor, I want permitted satisfaction results by team.

- Expose scoped rating history and aggregate counts with comments limited to authorised roles.
- Keep free text out of ordinary feeds and exclude invalidated invitations from totals.

**Verify** · Compare staff, requester and integration access before and after reassignment.

### [B03](https://github.com/decagondev/freshdesk-lite/issues/165) · Report volume and workload

P2 · M · Epic [B](https://github.com/decagondev/freshdesk-lite/issues/112) · Requires [B02](https://github.com/decagondev/freshdesk-lite/issues/164)

As a team lead, I want reliable counts by team, type and product.

- Show bounded period filters, workload and trend counts with an explicit time zone and definition for unassigned work.
- Shared filters always enforce current team visibility and count each case once.

**Verify** · Reconcile a labelled ledger with reassignment, retired fields, duplicate events and midnight boundaries.

### [B04](https://github.com/decagondev/freshdesk-lite/issues/166) · Report response times and service outcomes

P2 · M · Epic [B](https://github.com/decagondev/freshdesk-lite/issues/112) · Requires [B03](https://github.com/decagondev/freshdesk-lite/issues/165), [S07](https://github.com/decagondev/freshdesk-lite/issues/162)

As a supervisor, I want comparable service measures.

- Report first reply, resolution, satisfaction and optional target compliance with denominators and exclusions.
- Show unavailable measures when clocks are disabled and separate reopened or unanswered requests.

**Verify** · Compare report results with hand-computed cases including pauses and missing feedback.

### [B05](https://github.com/decagondev/freshdesk-lite/issues/167) · Export scoped aggregate reports

P2 · M · Epic [B](https://github.com/decagondev/freshdesk-lite/issues/112) · Requires [B04](https://github.com/decagondev/freshdesk-lite/issues/166)

As an analyst, I want to reuse the same figures in another tool.

- Expose paged aggregate downloads and scoped API access using identical report definitions.
- Recheck authorisation, neutralise spreadsheet formulas and omit raw comments and personal fields.

**Verify** · Compare totals across browser, export and service API and revoke access during paging.

### [J01](https://github.com/decagondev/freshdesk-lite/issues/168) · Link related requests

P2 · S · Epic [J](https://github.com/decagondev/freshdesk-lite/issues/113) · Requires [N07](https://github.com/decagondev/freshdesk-lite/issues/155)

As an agent, I want to recognise related issues without mixing histories.

- Create reversible symmetric relationships with explicit reasons and stable references.
- Do not reveal the other case to a user without access to both.

**Verify** · Test circular links, repeated requests, hidden groups and independent access changes.

### [J02](https://github.com/decagondev/freshdesk-lite/issues/169) · Preview a duplicate merge

P2 · M · Epic [J](https://github.com/decagondev/freshdesk-lite/issues/113) · Requires [J01](https://github.com/decagondev/freshdesk-lite/issues/168)

As an agent, I need to understand the effects of a merge.

- Show surviving case, participants, file visibility, active timers and outstanding deliveries before any write.
- Refuse incompatible ownership, queued sends and unsafe audience expansion with a specific reason.

**Verify** · Exercise private files, distinct companies, unresolved deliveries and stale versions in preview.

### [J03](https://github.com/decagondev/freshdesk-lite/issues/170) · Commit a reviewed duplicate merge

P2 · M · Epic [J](https://github.com/decagondev/freshdesk-lite/issues/113) · Requires [J02](https://github.com/decagondev/freshdesk-lite/issues/169)

As a supervisor, I want a traceable single working case.

- Lock both records, retain original references and history and route future replies to the approved destination.
- Preserve message audiences, suppress duplicate effects and record the decision for recovery.

**Verify** · Race two commits, replay after interruption and verify old links, private visibility and report counts.

### [J04](https://github.com/decagondev/freshdesk-lite/issues/171) · Link an engineering issue through a generic adapter

P2 · M · Epic [J](https://github.com/decagondev/freshdesk-lite/issues/113) · Requires [J01](https://github.com/decagondev/freshdesk-lite/issues/168), [X03](https://github.com/decagondev/freshdesk-lite/issues/43)

As an agent, I want a reviewed hand-off to a supported tracker.

- Support linking or creating one external issue through a simulated Jira-compatible adapter with edited summary.
- Preserve existing GitHub links and reconcile uncertain creation before retry.

**Verify** · Use fake success, duplicate click, missing permission and delayed confirmation cases.

### [J05](https://github.com/decagondev/freshdesk-lite/issues/172) · Synchronise engineering status and reviewed comments

P2 · M · Epic [J](https://github.com/decagondev/freshdesk-lite/issues/113) · Requires [J04](https://github.com/decagondev/freshdesk-lite/issues/171)

As an agent, I want engineering progress without copying internal discussion to customers.

- Map approved states both ways and require review before sharing a selected comment.
- Deduplicate external IDs, stop echo loops and prevent automatic public replies.

**Verify** · Replay reversed updates and private comments, pause sync and verify one effect per event.

### [L01](https://github.com/decagondev/freshdesk-lite/issues/173) · Publish internal guidance separately

P2 · M · Epic [L](https://github.com/decagondev/freshdesk-lite/issues/114) · Requires [N07](https://github.com/decagondev/freshdesk-lite/issues/155)

As an editor, I want a staff-only knowledge collection.

- Version audience and approval independently from public guidance and scope access by team.
- Public search, public links, feeds and assisted drafting exclude internal revisions.

**Verify** · Compare each surface before and after a visibility change and membership revocation.

### [L02](https://github.com/decagondev/freshdesk-lite/issues/174) · Search and use staff guidance safely

P2 · M · Epic [L](https://github.com/decagondev/freshdesk-lite/issues/114) · Requires [L01](https://github.com/decagondev/freshdesk-lite/issues/173)

As an agent, I want an internal reference while preparing a reply.

- Search permitted articles and insert internal material only into private notes.
- Only currently published public excerpts can enter an editable public reply after explicit review.

**Verify** · Withdraw a result, change roles and verify that internal markers never enter a public draft.

### [L03](https://github.com/decagondev/freshdesk-lite/issues/175) · Record feedback on assisted suggestions

P2 · S · Epic [L](https://github.com/decagondev/freshdesk-lite/issues/114) · Requires [L01](https://github.com/decagondev/freshdesk-lite/issues/173), [A03](https://github.com/decagondev/freshdesk-lite/issues/37)

As an agent, I want to record why a suggestion helped or failed.

- Offer a rating and bounded reason linked to a suggestion identifier with optional local connector event.
- Never transmit raw case or suggestion text and allow a rating to be corrected.

**Verify** · Replay ratings, disable feedback and inspect the minimal simulated event.

### [L04](https://github.com/decagondev/freshdesk-lite/issues/176) · Review proposed classification values

P2 · M · Epic [L](https://github.com/decagondev/freshdesk-lite/issues/114) · Requires [L03](https://github.com/decagondev/freshdesk-lite/issues/175), [H03](https://github.com/decagondev/freshdesk-lite/issues/135)

As an agent, I want an optional classification suggestion.

- Have a simulated provider propose permitted field values from public text with an explanation.
- Require confirmation and reject stale, hidden, retired or invalid suggestions before writing.

**Verify** · Use labelled inputs for uncertainty, restricted content, invalid choices and a simultaneous edit.

### [L05](https://github.com/decagondev/freshdesk-lite/issues/177) · Preview reusable action sets

P2 · M · Epic [L](https://github.com/decagondev/freshdesk-lite/issues/114) · Requires [N07](https://github.com/decagondev/freshdesk-lite/issues/155)

As a team lead, I want repeatable ticket updates without surprise sends.

- Create a bounded preset for field changes, status and editable snippet insertion with a dry run.
- Require explicit application with version checks and keep delivery outside the preset.

**Verify** · Test a stale template, missing resolution field, unauthorised edit and zero implicit messages.

### [L06](https://github.com/decagondev/freshdesk-lite/issues/178) · Show temporary collision hints

P2 · S · Epic [L](https://github.com/decagondev/freshdesk-lite/issues/114) · Requires [N07](https://github.com/decagondev/freshdesk-lite/issues/155)

As an agent, I want to know when a colleague is already replying.

- Display expiring staff-only viewing and composing presence without sharing draft contents.
- Reconnect safely and retain server version checks when the presence service is unavailable.

**Verify** · Use two tabs, a disconnected client and revoked membership with a simulated clock.

### [L07](https://github.com/decagondev/freshdesk-lite/issues/179) · Route by field and team capability

P2 · M · Epic [L](https://github.com/decagondev/freshdesk-lite/issues/114) · Requires [L04](https://github.com/decagondev/freshdesk-lite/issues/176), [R02](https://github.com/decagondev/freshdesk-lite/issues/40)

As a dispatcher, I want eligible specialists to receive classified requests.

- Extend ordered creation rules with validated product and module conditions and eligible group capabilities.
- Explain the selected target, provide manual fallback and never override later manual decisions.

**Verify** · Compare preview to execution for overlaps, missing skills, retired choices and event replay.

### [L08](https://github.com/decagondev/freshdesk-lite/issues/180) · Rehearse optional modules and rollback

P2 · M · Epic [L](https://github.com/decagondev/freshdesk-lite/issues/114) · Requires [S07](https://github.com/decagondev/freshdesk-lite/issues/162), [B05](https://github.com/decagondev/freshdesk-lite/issues/167), [J03](https://github.com/decagondev/freshdesk-lite/issues/170), [J05](https://github.com/decagondev/freshdesk-lite/issues/172), [L02](https://github.com/decagondev/freshdesk-lite/issues/174), [L05](https://github.com/decagondev/freshdesk-lite/issues/177), [L06](https://github.com/decagondev/freshdesk-lite/issues/178), [L07](https://github.com/decagondev/freshdesk-lite/issues/179)

As a release lead, I want evidence each extension can be disabled independently.

- Run staged browser, service, performance and recovery checks with optional modules individually enabled and combined.
- Return to the default configuration without losing records, leaking internal guidance or sending pending actions.

**Verify** · Compare synthetic ledgers, clocks and reports before and after restore and repeat the MVP smoke journey.


## D0 · Devlog website

Open the static site offline, follow all seven views and original evidence, and regenerate from project records with no client credentials.

### [D01](https://github.com/decagondev/freshdesk-lite/issues/65) · Build the standalone devlog home and data export

P1 · M · Epic [D](https://github.com/decagondev/freshdesk-lite/issues/64) · Requires no earlier story

As a reader, I want a concise overview of the product, its current state and its next deliverable.

- Provide responsive HTML, CSS and JavaScript that work from disk with private repository and board links.
- Generate a dated snapshot from project records with separate delivery and prototype counts and no runtime GitHub access.

**Verify** · Rebuild from a clean checkout, compare totals to source data and open the home page offline at narrow and wide widths.

### [D02](https://github.com/decagondev/freshdesk-lite/issues/66) · Explore the plan and searchable development timeline

P1 · M · Epic [D](https://github.com/decagondev/freshdesk-lite/issues/64) · Requires [D01](https://github.com/decagondev/freshdesk-lite/issues/65)

As a reader, I want to go from a wave to an individual change and see the remaining work.

- Show wave outcomes, epic and status filters, acceptance checks, dependencies and ticket links.
- Render the living log newest first with search, next steps and links to related work.

**Verify** · Compare generated stories to the backlog, exercise filters, empty results, deep links and browser navigation.

### [D03](https://github.com/decagondev/freshdesk-lite/issues/67) · Explain quality, bugs, mitigations and how the service works

P1 · M · Epic [D](https://github.com/decagondev/freshdesk-lite/issues/64) · Requires [D01](https://github.com/decagondev/freshdesk-lite/issues/65)

As a maintainer, I need evidence and limitations in plain language to judge readiness.

- Show test layers and golden case counts, pilot gates, defects and risks with mitigations.
- Explain the ticket lifecycle, module boundaries and development process with links to source documents.

**Verify** · Check counts against fixtures and register, exercise filters and verify local versus live claims.

### [D04](https://github.com/decagondev/freshdesk-lite/issues/68) · Publish a local gallery and verify the complete static bundle

P1 · M · Epic [D](https://github.com/decagondev/freshdesk-lite/issues/64) · Requires [D02](https://github.com/decagondev/freshdesk-lite/issues/66), [D03](https://github.com/decagondev/freshdesk-lite/issues/67)

As a reader, I want real annotated product screenshots so I can understand the workflow before running it.

- Capture representative screens from a clean synthetic workflow, label their implementation stage and show accessible enlarged views.
- Document refresh and local preview, include the site in CI and validate all seven views with no external runtime dependency.

**Verify** · Regenerate screenshots and test navigation, keyboard focus, theme persistence, offline use and mobile layout.

### [D05](https://github.com/decagondev/freshdesk-lite/issues/74) · Keep the local journal current during development

P1 · M · Epic [D](https://github.com/decagondev/freshdesk-lite/issues/64) · Requires [D04](https://github.com/decagondev/freshdesk-lite/issues/68)

As a reader, I want project changes to appear in the open journal without reloading or losing my place.

- Refresh local data after tracked records or delivery state change and show last known good data during outages.
- Update an open page while preserving route, filters, focus and scroll and keep the offline export independent.

**Verify** · Simulate two successive changes and an outage, check browser state and verify a refresh from real project data.

### [D06](https://github.com/decagondev/freshdesk-lite/issues/76) · Keep journal refresh and board audits within API limits

P0 · S · Epic [D](https://github.com/decagondev/freshdesk-lite/issues/64) · Requires [D05](https://github.com/decagondev/freshdesk-lite/issues/74)

As a maintainer, I want cheap project reads so ongoing updates do not interrupt delivery.

- Use paginated REST requests through Windows GH for journal and board reads.
- Verify status mapping and issue closure without an expensive full GraphQL query.

**Verify** · Audit every card after a completed story and confirm a live export with the same statuses.

### [D07](https://github.com/decagondev/freshdesk-lite/issues/94) · Publish the static journal at wave close with Wrangler

P0 · M · Epic [D](https://github.com/decagondev/freshdesk-lite/issues/64) · Requires [D06](https://github.com/decagondev/freshdesk-lite/issues/76)

As a maintainer, I want the public devlog refreshed at wave boundaries without deploying the application.

- Use the existing freshdesk-lite Worker, export only reviewed static files and verify a test deployment.
- Trigger once on closing the final story of a product wave after board checks and allow recovery after a failed publish.

**Verify** · Check file allowlist, wave and repeat gates, remote content, navigation and previous version recovery instructions.

### [D08](https://github.com/decagondev/freshdesk-lite/issues/103) · Separate the MVP and post-MVP delivery plan

P1 · M · Epic [D](https://github.com/decagondev/freshdesk-lite/issues/64) · Requires [D07](https://github.com/decagondev/freshdesk-lite/issues/94)

As a project owner, I want a complete post-MVP backlog and independent journal totals so future additions preserve the active release.

- Register W6 through W8 with milestones, epics, testable child issues, dependencies and board status without changing existing product commitments.
- Separate MVP progress from post-MVP waves and extend end-of-wave publishing and previous-version checks without publishing private research.

**Verify** · Audit all GitHub cards and dependencies, test the 38-story MVP invariant and new plan filters on desktop and mobile, and simulate publication through W8.


## Z0 · Live verification

Keep the relevant production gates open until authorised live evidence or independent review is available.

### [M09](https://github.com/decagondev/freshdesk-lite/issues/87) · Verify a live mailbox and delivery before cutover

P0 · M · Epic [M](https://github.com/decagondev/freshdesk-lite/issues/5) · Requires [M01](https://github.com/decagondev/freshdesk-lite/issues/24), [M06](https://github.com/decagondev/freshdesk-lite/issues/29)

As an operator, I need real mailbox evidence before approving external mail.

- Record DNS and alignment checks for a dedicated test subdomain plus actual provider identifiers and retrieved headers.
- Confirm trusted sender evidence and hold unverified mail, then verify suppression, outage recovery, routing rollback and zero duplicate sends on the live pilot.

**Verify** · Send controlled round trips to Gmail and Outlook test inboxes and compare original raw headers.

### [A06](https://github.com/decagondev/freshdesk-lite/issues/183) · Reconcile human reviews before draft activation

P1 · M · Epic [A](https://github.com/decagondev/freshdesk-lite/issues/7) · Requires [A04](https://github.com/decagondev/freshdesk-lite/issues/38)

As an operator, I need independent evidence before exposing a draft model.

- Freeze a held-out set, record versioned model and prompt results and reconcile two independent human reviews.
- Publish quality, latency and cost results with rollback evidence and leave the flag off on any hard failure.

**Verify** · Run the AI release protocol in docs/quality.md and compare with canned-only handling.

### [X04](https://github.com/decagondev/freshdesk-lite/issues/189) · Verify connectors in approved sandboxes

P2 · M · Epic [X](https://github.com/decagondev/freshdesk-lite/issues/9) · Requires [X01](https://github.com/decagondev/freshdesk-lite/issues/41), [X02](https://github.com/decagondev/freshdesk-lite/issues/42), [X03](https://github.com/decagondev/freshdesk-lite/issues/43)

As an operator, I need evidence that provider delivery can be controlled and reversed before pilot use.

- With explicit approval confirm signed events, Slack urgent filtering and one reviewed issue per escalation against scoped installations.
- Exercise pause, removal, ambiguous outcomes, reconciliation and rollback without support data.

**Verify** · Capture redacted provider identifiers and reconcile duplicates against the originating event.

### [C06](https://github.com/decagondev/freshdesk-lite/issues/193) · Verify channel pilots and rollbacks

P2 · M · Epic [C](https://github.com/decagondev/freshdesk-lite/issues/10) · Requires [C01](https://github.com/decagondev/freshdesk-lite/issues/44), [C02](https://github.com/decagondev/freshdesk-lite/issues/45), [C03](https://github.com/decagondev/freshdesk-lite/issues/46), [C04](https://github.com/decagondev/freshdesk-lite/issues/47), [C05](https://github.com/decagondev/freshdesk-lite/issues/48)

As an operator, I need a limited approved pilot per channel before enabling real traffic.

- Confirm approved embedding, chat recovery and messaging eligibility with scoped pilot accounts.
- Reconcile call outcomes and demonstrate disable and rollback per channel while preserving queued work.

**Verify** · Attach redacted channel results and review retention, consent and operational ownership.


## Y0 · Delivery process

Confirm project ownership and status without changing product release counts.

### [F11](https://github.com/decagondev/freshdesk-lite/issues/185) · Show and verify GitHub ownership on claimed work

P1 · S · Epic [F](https://github.com/decagondev/freshdesk-lite/issues/1) · Requires [F06](https://github.com/decagondev/freshdesk-lite/issues/49)

As a project owner, I need my account visible when a ticket is claimed.

- Enable Assignees on the Delivery and Epics views and backfill the owner on all started and completed issues while preserving other assignees.
- Assign decagondev before moving a story or parent to In Progress and reject missing ownership in preflight and closure audits.

**Verify** · Verify both saved view configurations, inspect every started and completed issue and test missing, wrong and additional owners.
