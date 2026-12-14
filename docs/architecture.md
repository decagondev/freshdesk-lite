# Architecture and product contracts

**Target** · Small support team, one initial mailbox, English UI, verified customers. The lab is a disposable reference implementation. Its user selector, in-memory store and keyword matcher must stay local. W0 introduces production foundations in a separate application.

## Decisions

| Decision | Rationale and cost | Revisit when |
| --- | --- | --- |
| One modular TypeScript application, Node 24, server-rendered web UI with interactive components, JSON endpoints and a worker from the same repository | One language across browser, server and tests. One migration path and shared transactions. Worker can scale separately. Enforce imports at module boundaries. | A measured bottleneck, independent availability requirement or separate owning team justifies splitting a module. |
| Postgres for primary data, text search and transactional outbox | One recovery point. Avoid synchronising several stores. Polling adds latency and requires indexes and job leases. | Search relevance or job backlog misses a measured target after tuning. |
| Managed identity and managed email behind interfaces | Reduce account lifecycle and delivery operations. Still need local membership checks, recovery procedures and provider contract tests. | Residency, cost, trusted sender signals or integration requirements fail pilot checks. |
| Plain text first and explicit channel selection | Reduces formatting surprises and makes the recipient visible. No reply-all, attachment downloads, message merge or auto-forward by default. | Pilot feedback and isolation tests justify each addition. |

### Critical path

```mermaid
flowchart LR
  Portal[Portal] --> Access[Identity and access]
  Inbox[Agent inbox] --> Access
  Access --> Tickets[Tickets and conversations]
  Inbox --> Assist[Draft assistant]
  Portal --> KB[Public knowledge]
  Assist --> KB
  Assist --> Preview[Agent review]
  Preview --> Access
  Mail[Verified mail intake] --> Queue[Durable receipt]
  Queue --> Match[Thread decision]
  Match --> Tickets
  Match --> Hold[Review queue]
  Tickets --> DB[(Postgres commit)]
  DB --> Worker[Outbox worker]
  Worker --> Sender[Mail provider]
  Worker --> Links[Optional connectors]
```

The diagram shows logical flow. All browser requests pass through access checks. The draft module has no send capability. Writes go through the owning module. A service operation can share a database transaction with other module operations without letting one module update another's tables directly.

## Ownership and invariants

All business rows carry workspace_id. Use opaque IDs and composite foreign keys including workspace_id. Ticket numbers are unique only inside the workspace. Store UTC timestamps and a per-ticket sequence for timeline order.

| Module | Owns | Contract |
| --- | --- | --- |
| Identity | Workspace, membership, contact, verified channel identity | Derive actor and workspace from the session. Resolve a contact separately from a staff login. Recheck active membership on read, write and export. |
| Tickets | Ticket, participant, message, activity, command receipt | Own all lifecycle changes. Unique ticket sequence. Require a version for staff edits and an idempotency key for retryable writes. A private note can never be reclassified by editing. |
| Portal and inbox | Read projections and query preferences | Use distinct public and staff serializers. Never send hidden notes to the browser for client-side filtering. Paginate by updated_at and ID. |
| Mail | Mailbox, external message map, inbound receipt, suppression, delivery history | Normalise sender and references, then call a ticket command. Separate logical messages, provider acceptance and recipient outcomes. See [mail contract](email.md). |
| Knowledge | Category, folder, article, revision, publication pointer | Search and retrieval read only current eligible revisions. Withdrawal removes access immediately. Keep version references for audit. |
| Templates | Snippet and team or personal scope | Substitute approved fields once, escape for the output context, reject missing fields and keep preview editable. |
| Assistance | Evidence selection, ephemeral suggestion, feedback | Input is limited to necessary public context and published sources. Output is a suggestion or abstention. No tools, direct customer actions, account decisions or automatic send. |
| Operations | Audit events, delivery outbox, leases, failed jobs | Commit mutation, audit and pending work together. No external network calls inside a write transaction. |
| Optional modules | Rule versions, connector subscriptions, channel conversations | Consume allowlisted events or invoke the same ticket commands. Disabled by default per workspace. |

### Access matrix

| Capability | Visitor | Verified requester | Agent | Admin |
| --- | --- | --- | --- | --- |
| Published guidance | Public only | Public only | Yes | Yes |
| Open and read requests | No | Own only | Workspace | Workspace |
| Reply | No | Own public thread | Workspace, visible recipient | Same |
| Notes, claim, resolve | No | No | Workspace | Workspace |
| Draft articles and personal snippets | No | No | Yes | Yes |
| Publish, manage team snippets, review held mail, configure staff and integrations | No | No | No | Yes |

No implicit access via a company domain, guessed ticket number, phone number or CC. Apply the same visibility rules to counts, search, attachments, exports, notifications, logs and retrieval. Contacts across channels remain separate until verified and deliberately linked.

## Lifecycle

1. Creation commits an open ticket at normal priority, unassigned, with its first public message. Priority options are low, normal, high and urgent. Assignment is independent from state.
2. Agents can move open to pending or resolved, pending to open or resolved, and resolved to open or closed. Pending means waiting for the requester. Closing is a deliberate staff action. No timer runs.
3. A public customer reply keeps open open and returns pending or resolved to open. A response to a closed ticket starts a linked new request. Private notes never change state or create delivery work. A public agent response leaves state unchanged unless the agent explicitly selects a legal transition.
4. Closed history is immutable. Duplicate commands return the prior result. Record actor, original time, cause and previous and next values for state changes. Keep note bodies out of the audit feed.

## HTTP and event sketch

| Operation | Input and result |
| --- | --- |
| POST /v1/me/tickets | Subject, body and Idempotency-Key. Derive requester. Return 201 with ID, number and version. Same key and payload returns original result. Reject conflicting reuse. |
| GET /v1/me/tickets and /v1/me/tickets/{id} | Owner-scoped public projection and cursor. Missing and foreign tickets return 404. |
| POST /v1/me/tickets/{id}/replies | Append as requester with request key. Return new linked number for closed tickets. |
| GET /v1/agent/tickets | Queue, status, priority, query and cursor. Return scoped rows, counts and next cursor. |
| PATCH /v1/agent/tickets/{id} | Owner, state or priority plus If-Match version. Stale writes return 412. Reload, preserve local edits and explicitly reconfirm. |
| POST /v1/agent/tickets/{id}/replies or /notes | Separate commands, version and key. Public sends return message and optional pending delivery ID. Reject recipient fields on notes. |
| GET /v1/articles?q=… | Published title, excerpt and revision ID. Recheck visibility on detail reads. |
| POST /v1/agent/tickets/{id}/suggestions | Return draft, cited revisions and ticket version or a reason for abstention. Recheck source eligibility on insert. |

Validate bounds and workflow state on the server. Invalid input returns field errors. Log correlation IDs instead of bodies. A retry key is scoped to workspace, actor and operation with a payload fingerprint. Store a unique constraint and serialize state changes at ticket level. Within a transaction, check for a completed retry before rejecting an old version.

Example event for internal dispatch, with synthetic identifiers only.

```json
{"event_id":"evt_01","type":"ticket.created.v1","workspace_id":"ws_1","ticket_id":"t_42","version":1,"occurred_at":"2026-12-13T12:00:00Z","correlation_id":"c_55"}
```

A worker leases rows, increments attempts, calls adapters outside locks and records completion. Consumers deduplicate event IDs. Recheck current permissions and subscription state on replay. An out-of-order event cannot undo newer state. Index pending jobs by next attempt and queue reads by workspace, owner, state, updated time and ID. Rehearse migration rollback with additive schema changes before removal.

## Optional ports

- **Rules.** On creation only, evaluate a bounded ordered list of mailbox equality and literal subject contains conditions. First enabled match wins. Apply assignment or priority once before publishing the created event. Record version and decision. No chained actions.
- **Outbound events.** Per-workspace approved destinations, minimal payload, delivery ID, timestamp and signature. Rotate credentials through managed configuration. Retry transient failures only for idempotent destinations. Show paused, failed and replayed states.
- **Slack.** One approved channel using [incoming webhooks](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/). Post urgent reference, priority and staff link. No customer text. Review ambiguous timeouts manually.
- **GitHub.** One approved repository via a scoped installation with [Issues write access](https://docs.github.com/en/rest/issues/issues). Agent reviews a redacted summary before creation. Store one link per escalation and reconcile uncertain outcomes. The Windows GH account used to manage this development project is separate from any future runtime integration.
- **Chat.** Embedded form first. For live handoff use a scoped conversation ID, client message UUID, server sequence, reconnect cursor and expiry. Start with HTTP posts and server-sent events. Fall back to the form if unstaffed. Never replay a prior visitor's history on a shared browser.
- **Messaging.** Map provider conversation and message IDs, consent and last inbound time. For a WhatsApp pilot enforce the [customer service window](https://www.twilio.com/docs/whatsapp/key-concepts) at dispatch as well as compose. Initially reject outbound messages outside the 24-hour window. Recheck current provider rules at launch.
- **Voice.** Manual callback first. A later provider adapter may ingest call state and timestamps only. Confirm identity before linking. Keep audio, transcription and automated calling out of scope.

## Operations before live data

Choose a deployment region, define backup retention and restore targets, document who can export or erase records, and test deletion propagation through derived data. Keep local, staging and production identities and destinations isolated. Require reviewed configuration for outbound traffic. Rate-limit intake and generation per workspace. Alert on sustained queue age, provider rejection, unprocessed receipts and repeated worker failures. Every alert needs a named responder, pause procedure and recovery check. These are operational health checks independent of any SLA engine.
## Article workflow

Use Articles as staff. A draft contains a category, folder, title and plain text. Each save creates an immutable numbered revision with a new author and timestamp. The publishing pointer stays unchanged. Admins choose Publish revision to approve the latest saved revision or Withdraw article to clear public access. A stale version must be reviewed before approval. The public query and detail endpoints read the same published_articles view. Every read scopes to the requested public workspace slug and omits author identifiers, drafts and internal change history.
## Saved replies

Agents and administrators maintain their own personal replies. An administrator can create team replies that other staff can read. Personal text and controls stay private to the owner, including for administrators. Scope is fixed at creation. Each edit checks the version and every change records an audit event without the text. Archive removes an item from active selection. The supported placeholders are {{requester}}, {{number}} and {{agent}}.
From an open ticket, choose Use a saved reply. Filter by folder, name or body. Preview resolves values once and rechecks access, archive, version and text at insertion. Mail-only sender names are unknown. Pick a template without a requester field in that case. Only the ordinary Send reply button publishes the edited draft.
## Draft evidence

A staff member requests POST /v1/agent/tickets/{id}/evidence with an empty JSON object. Only the latest public requester message qualifies as the question. Screen the subject locally too. Cap questions at 600 characters and published bodies at 2,000. The English full-text query requires all remaining terms after removing common question wording. Rank up to three same-workspace articles by title and body, then title and ID. The payload contains the question and only source IDs, revision numbers, titles and bodies. Keep the ticket version outside that payload. Empty results, closed cases, policy matches and oversized input produce an abstention. This local lexical filter is deliberately narrow and cannot detect every sensitive request. Do not use it as permission to send data to an external service.
## Simulated suggestion provider

The default daily budget is zero. For a synthetic local exercise use `npm.cmd run drafts -- north 10` and restore `npm.cmd run drafts -- north 0` afterwards. Limits apply per UTC day and workspace. Re-enabling does not reset usage. Failed, uncertain and timed-out attempts count. The simulated adapter accepts a question and exactly one current public source, has no tools and can only return the exact article body and ID. POST /v1/agent/tickets/{id}/suggestions accepts an empty object. Ambiguous matches, malformed output, missing citations, timeouts after two seconds, exhausted budget and stale evidence all fall back to manual composition. No credential, external request, ticket update or delivery is involved. This is an extraction baseline. It cannot validate an external language model.
## Agent review

When local assistance is enabled, an open conversation offers Suggest a reply in the public composer. Inspect the simulation label and open the linked article in a separate tab. Discard leaves prior work intact. Insertion updates the editable public text only. The normal Send reply command still requires explicit submission and a current ticket version.

Review records bind one actor, ticket version and published article revision to a random suggestion ID. No prompt or generated text is stored in these records or the audit feed. Insertion and assisted submission recheck access, budget enablement, ticket state and the publication pointer under transaction locks. Clear the entire reply to remove the association and return to manual composition. Customer activity, property changes and staff notes advance the ticket version and conservatively invalidate earlier suggestions.
## Ordered creation rules

Admins open **Routing rules** to try changes before publication. Routing starts off. Up to 20 rules run in list order. Each enabled rule requires a literal subject fragment, an exact receiving address or both. Comparisons ignore case and both conditions must hold when provided. Leave the receiving address blank to test a portal request. The first match supplies a priority, an active staff assignee or both. There is no rule chaining. The preview has no ticket, receipt or audit side effects and the sample is discarded on reload.

Publish creates an immutable workspace version, records the actor and rejects a stale version or an invalid staff target. Reorder, disable or remove individual rules and publish again to supersede a version. To return to manual triage, select Off and publish. Replace any stale targets or remove their rules first. Use synthetic data for names, addresses and samples. See [labelled cases](../evals/routing.json) and the service and browser routing tests.
Each new ticket records a single decision in the creation transaction, including follow-ups to closed history. Only mail contacts supply a receiving mailbox. A missing version represents the default off state. The decision points at the immutable published version and rule position. An inactive target leaves the ticket unassigned for review and retains the matched priority. No further rules run. Agents see the original outcome beside current properties. Manual edits remain authoritative and the portal projection omits all routing details. Replaying a command or inbound delivery cannot reapply a decision. There is no historical backfill, reply trigger or notification from the rule evaluator.
## Connector rehearsal

As an administrator open **Connectors**, enable a local destination, submit a synthetic ticket and run `npm run connectors` in the staging checkout. Refresh delivery history. The command processes up to 50 due attempts and exits. It sends no network traffic. Only new tickets while enabled are included. Pause retains the queue, resume lets it drain and removal cancels pending jobs. A request already handed to a receiver may still arrive. Completed receipts survive removal.

The ticket transaction enqueues one job per approved destination after routing. The worker leases a due row for one minute, commits, checks the subscription again and dispatches outside the transaction. The receiver checks the HMAC of the exact JSON bytes and deduplicates by workspace and event ID. The payload contains only a ticket number, event ID, creation timestamp and `ticket.created.v1`. Local endpoints share ephemeral test signing material within a worker process. There is no live endpoint or credential configuration.

Timeout is three seconds. The idempotent consumer can receive the same ID after 30 and 60 seconds. Rejection, three failed attempts or expiration of a third lease lead to review. Inspect the receiver before replay. An admin replay keeps the event ID, resets the attempt count and records the actor. Monitor the latest 100 items with review first. Use [#189](https://github.com/decagondev/freshdesk-lite/issues/189) for authorised sandbox evidence including persistent key management and rotation.
### Slack alerts in staging

The Slack selector starts off. Choose one approved local channel in **Connectors** and save. The same worker simulates one alert per ticket when created urgent or first raised to urgent while enabled. No historical scan runs. Only channel, reference number, urgent priority and a staff desk link reach the simulated receiver. Run the worker with the same `DESK_PORT` as the desk if overriding 4190. Workspace membership and staff permissions apply on opening a link.

A timed-out, rejected or expired attempt always waits for review. The administrator can check the simulated receipt and queue another attempt only when absent. A rejected destination displays a configuration error. Disabling or changing the channel cancels outstanding jobs and leaves prior deliveries intact. A message handed off before disable can still arrive. Live Slack remains gated by #189, including external reconciliation where a local receipt alone cannot establish delivery.
### Reviewed engineering issues

An administrator enables the simulated GitHub installation in **Connectors**. The only available repository is `sandbox/engineering`. Staff open **Escalate to GitHub** on a ticket, write a technical summary, check the exact preview and confirm. A preview is valid for 15 minutes, one staff member and one ticket version. No automatic copying of subject, messages or notes. Use synthetic content only. Review is manual and does not guarantee redaction. Preview text and command receipts are stored locally.

Run `npm run connectors` and reload the ticket for a staff-only link. This opens the simulated issue as JSON. The worker rechecks staff and installation access before dispatch. A denial requires a new preview. A timeout or interrupted send stays on hold until staff check the simulated repository. An existing issue restores the link. Confirmed absence permits a new review. The local repository enforces one issue per ticket. Disabling blocks new work and leaves linked issues available. No Windows GH credentials or live repositories are used by the application. Keep real installation, permission and reconciliation checks open in #189.
## Embedded help and asynchronous intake

Open [the local example](http://127.0.0.1:4190/support/demo). It includes a permanent portal link beside the launcher, so a script failure still leaves a route to support. For a separate staging host serve the following inside the body at `http://127.0.0.1:4193`. Only that origin and the desk's own origin can frame the widget. Parent origin and frame policy must agree. The host receives no request, code or article content through messages.

```html
<a href="http://127.0.0.1:4190/" target="_blank" rel="noopener">Open support portal</a>
<script src="http://127.0.0.1:4190/assets/embed.js" data-workspace="north"></script>
```

Search uses published articles. When staff are offline, an active requester can leave a message using a ten-minute verification code in the local mailbox. This requires a connection to the desk. The widget omits cookies, has no request history and never starts a portal session. Repeating the same submission with the same unexpired code returns the same reference. A different submission needs another code. Close or Escape discards the frame. Follow-up uses a separate portal sign-in.

For rollback remove the embed script, retain the portal link and leave existing tickets intact. Production origins, contact policy and cross-browser pilot evidence are pending [#193](https://github.com/decagondev/freshdesk-lite/issues/193).
### Staffed chat

From the inbox choose **Take chats for 15 minutes**. Active chat links appear there. In the widget request a code, write the first message and opt into chat. With no available staff the same submission becomes one asynchronous request. If staffing ends during chat, follow-ups stay on that ticket. Choose **Go offline** to withdraw availability early. Presence is a timed declaration, independent of the tab and sign-out.

The visitor page keeps a random session value in memory. Only its digest is stored. The session refers to one ticket for up to 30 minutes. Each message carries a client UUID. Acknowledgements reference committed messages, so retrying the same text and UUID after losing a response is safe. The HTTP reader polls every two seconds, resuming at a cursor over public messages only. Staff see an activity prompt and can refresh before replying. Agent replies use the existing version check. Polling keeps staging simple and adds delay and database reads. Revisit streaming before a larger pilot.

Ending chat blocks further chat access. Closing the frame drops the local session value and does not end the ticket. Use verified portal access to continue after closing, reloading or expiry. The widget never restores a previous visitor's conversation. Two-client recovery requires the same live session value and is tested with synthetic clients only.
### Local messaging pilot

Use the staging CLI as the trusted provider simulator. The following synthetic sequence enables the north workspace, records consent and creates a messaging enquiry. Reply from the agent inbox, run dispatch, then reload the ticket to see the outcome.

```powershell
npm.cmd run messaging -- on north
npm.cmd run messaging -- opt_in north event1 visitor1
npm.cmd run messaging -- message north event2 visitor1 conversation1 Hello
npm.cmd run messaging -- dispatch
npm.cmd run messaging -- opt_out north event3 visitor1
npm.cmd run messaging -- off north
```

One simulated account per workspace supplies verified sender and conversation IDs. Channel contacts cannot sign in and remain separate from portal and email contacts. No public ingestion route is installed. Reusing the same provider event has no effect. A conflicting reuse or change of sender on a conversation is rejected.

The simulated policy permits plain text only with current consent and before 24 hours since the last accepted inbound message from that sender. The service checks both when queueing and dispatching. Opt-out events or a STOP message block pending sends. Opting back in does not restore them. Disabling messaging stops dispatch and blocks outstanding work. Private notes remain available. Revisit provider policy, inbound verification, delayed events and live delivery in #193.
### Manual calls

Open **Calls** as staff. Select an outcome, enter a private summary and optionally schedule a manual callback in local time. Supply a ticket reference only after verifying the caller and confirming that reference with them. This is staff attestation. A number alone is never sufficient. Call metadata stays in the staff queue. The summary is a private note on the ticket. The callback list orders pending items first and displays up to 100 entries.

Without a reference each submission starts a separate unlinked phone request with a new non-login contact, even when two calls use the same number. The phone request accepts only staff notes. No recording, automatic dialling, contact lookup or automatic merge takes place. Completing a callback records the staff member and time. Use only synthetic details until retention and pilot checks in #193 are resolved.
### Simulated call events

In staging, enable the local adapter and provide an opaque synthetic call ID. The CLI accepts only state, ID and an optional ISO timestamp for a provider event. The adapter discards additional fields, including audio, transcript and caller details, before storage. It never places calls.

```powershell
npm.cmd run voice -- on north
npm.cmd run voice -- event north demo1 ringing
npm.cmd run voice -- event north demo1 missed
```

Open **Calls**, select the missed event, supply a time and private summary and choose **Confirm callback**. Without a verified reference this creates a separate unlinked request. Repeated confirmations cannot add another callback. A completed event takes precedence over missed, and missed over ringing. An earlier state cannot reopen review. A completion before confirmation removes a pending suggestion. A completion after confirmation flags the discrepancy on Calls and leaves the staff task for a human to review.

```powershell
npm.cmd run voice -- event north demo1 completed
npm.cmd run voice -- off north
```

Off stops new ingestion without deleting existing work. The six [labelled sequences](../evals/voice.json) define the simulator contract. Provider-specific semantics and rollback evidence remain open in #193.
## Workspace contacts

Staff use **Contacts** to search by display name or address, open a profile from a ticket, create a record without a sign-in and edit its display name. A manually entered email starts unverified. The directory has no invitation or send side effects. Names can change without changing a message author.

Migration 027 projects one contact per original requester in the same workspace. A trigger projects new authors, including non-login channel identities. The same `backfill_contacts()` function can run again without duplicating a contact, resetting a name or restoring a removed association. The original author key is stable. A separate nullable membership association carries no access rights. No match is inferred from shared addresses. Staff-only contact metadata is excluded from portal responses.

An existing portal identity is its own member association. Channel evidence is recorded only after a successful portal or widget verification or from the existing verified mail and messaging intake paths. Unknown calls have no verified address. The old desk can run with these additional tables still in place. Keep them on rollback so that names and channel evidence survive.
### Review a requester association

An administrator opens an inbound mail contact in **Contacts**. The review shows other records sharing the address and requires a deliberate selection and identity confirmation. Only a verified mail sender and an active requester verified through sign-in or the widget at the same address can be linked. Manually entered addresses and messaging handles cannot establish a match. Even a single match is never selected automatically.

Confirmation recomputes the match set, contact version and administrator identity and rejects stale evidence. The link is for staff context. It changes neither ticket ownership nor historical authorship. **Unlink requester** reverses a mistaken association. Revoking membership removes secondary links and requires fresh verification on reactivation. Both actions record who acted. The original portal author remains associated with its own member record. Retain link events on rollback.
### Company context

Agents and admins create or rename companies under **Contacts → Manage companies**. The directory enforces a case-insensitive name per workspace. Set **Contact company** on a profile. Ticket creation copies the current company of the original requester contact, independently of any secondary member link. This includes new follow-up tickets. Older cases keep their original company ID. A company rename updates the displayed label everywhere.

Use **Ticket company** to correct one open case. This follows the same version check and history as other property changes. Select **No company** to remove the association. Neither association grants portal access. Reverting the application preserves the independent keys in the database.
### Staff case history

Expand **Customer history** or **Company history** in a conversation. The current ticket is excluded. The customer list uses the original requester and any deliberately linked identities. Company history follows the case's saved company. The service selects staff-visible tickets in the workspace before computing totals or returning links. It never returns message text or adds related cases to the portal.

Results use descending ticket numbers and a five-item page. The cursor keeps the first page's newest number as an upper bound. New arrivals appear on a fresh read. Removing an association changes eligibility immediately on subsequent reads. Case links open separately to preserve an unsent reply. The history view is read-only and can be rolled back with the application.
### Scoped change events

[Change subscriptions](integration.md#signed-change-subscriptions) use the same approved local destinations and the versioned read feed. The scanner enqueues references in one transaction and the simulated consumer writes receipts independently. Dispatch holds shared locks on the reader and subscription through local acceptance. This lock boundary is specific to the in-process simulator. Live network adapters need separate leases and persistent signing keys before activation.
