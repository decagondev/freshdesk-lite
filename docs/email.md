# One-mailbox pilot

Scope · M01–07 covers staging. [M09 · #87](https://github.com/decagondev/freshdesk-lite/issues/87) retains the live domain, real mailbox, placement and cutover gate. No DNS or mailbox changes have been made.

## Local rehearsal

Run `npm.cmd run pilot:mail` to print both synthetic exchanges including the original and retrieved headers. The simulator has no external transport. Gmail and Outlook are names for two local fixture profiles, one with folded references. Neither profile models provider policies or measures deliverability.

On 13 December the simulated MX route, return path, SPF and DKIM domain comparisons, DMARC verdict and TLS flag all matched the expected configuration for help@pilot.north.example. The simulated send records were `sim-576ba7c2e4abb7184ca40915` and `sim-4f53c6c301f98610918a5418`. Both reply headers referenced the exact generated Internet Message-ID. These comparisons exercise the adapter contract. Live DNS and message authentication have no result yet.

The receiving adapter must supply an independently verified address, an alignment result and an explicit forwarding signal. Only one matching From address is eligible. Missing evidence, conflicting Reply-To or forwarding goes to review. Values in the message’s own Authentication-Results field do not count as evidence.

## Provider decision

Trial a managed inbound and outbound service on a dedicated test subdomain. Resend is the first candidate because it documents [inbound content retrieval](https://resend.com/docs/dashboard/receiving/get-email-content), [sent Message-ID access](https://resend.com/changelog/message-id-for-sent-emails) and [idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys). Keep an adapter with receive, fetch, send and delivery-event mapping operations. Compare against the team's existing mail provider if domain control, trusted authentication results, regional processing, retention or pricing fail the pilot. Avoid running an SMTP server.

1. Use controlled test accounts and a dedicated routing address. Record current configuration and the rollback owner. Verify receiving route, return path and sender domain independently. Leave primary business MX records alone.
2. Check SPF, DKIM, DMARC alignment, transport encryption and actual received headers. Follow [Google sender guidance](https://support.google.com/mail/answer/81126), including requirements that vary by volume and type. Use a stable From identity and monitored Reply-To. Keep support traffic separate from promotions. Recheck requirements before rollout.
3. Prove both directions with two mailbox providers. Confirm the receiving service supplies trustworthy sender-authentication evidence. A verified provider callback authenticates the event source only. A From string by itself cannot establish requester identity. If evidence is insufficient, hold for verification via the portal. Validate forwarding behaviour before accepting forwarded traffic.

## Inbound sequence

Check the [provider signature](https://resend.com/docs/webhooks/verify-webhooks-requests) against the original event bytes. Resolve the mailbox from configured envelope routing. Reject invalid events. Save the event ID with a unique provider/account constraint and commit before acknowledging. A duplicate already committed is safe to acknowledge. On database failure let delivery retry. Fetch body and headers in the worker because the notification carries metadata. Cap fetch size, retries and time. Preserve a reviewable error on failure.

Use a second unique key for the provider email within the mailbox. Index the actual Internet Message-ID separately from the provider record ID. If identical Internet IDs arrive under different provider IDs, compare sender and a content fingerprint. Identical retransmission is a no-op and conflicting reuse goes to review. Parse MIME with a maintained library, prefer plain text, render sanitised content and show omitted attachment placeholders. Keep quote trimming reversible. Avoid storing raw MIME indefinitely.

Use [RFC 5322 `3.6.4](https://www.rfc-editor.org/rfc/rfc5322.html#section-3.6.4) to parse In-Reply-To and References into a set of parent identifiers. Preserve identifier case and remove syntax consistently. Evaluate in this order within one workspace and mailbox. The [golden set](../evals/thread.json) starts after normalisation.

| Evidence | Decision |
| --- | --- |
| Committed duplicate | Return previous outcome without a second append |
| Bounce, complaint, auto-response or own loop | Route delivery events separately, suppress automatic replies and omit from customer intake. See [RFC 3834](https://www.rfc-editor.org/rfc/rfc3834.html). |
| Sender evidence missing, multiple destination mailboxes or unverified forwarded identity | Hold for review |
| Trusted new message with no parents and no ticket hint | Create one open ticket, with a channel identity scoped to that mailbox |
| Hint alone, all parents unknown, multiple local matches, different requester or conflicting hint | Hold without disclosing any candidate history |
| Exactly one local match and verified original requester | Append when open, reopen pending or resolved, create a linked follow-up for a closed ticket |

Unknown older references alongside one valid match are tolerated. Never match by similar subjects, display names, phone numbers or a CC alone. A reviewer may dismiss, create new or confirm a verified association with an audit reason. Re-evaluate against current state under lock. If a sent ID is still being recorded, recheck the held reply before manual review.

## Outbound sequence

The public reply and outbox entry commit together with a stable logical send key. Portal-only conversations stay in the portal unless a separate notification policy is enabled. Notes produce no send job. Show destination, queued state and subsequent outcome to staff. Use the last public mail parent for In-Reply-To and its reference chain plus parent for References. Save the final Internet Message-ID returned by the provider. A subject reference helps the user recognise the ticket.

A worker leases pending jobs and rechecks workspace, recipient suppression and pause state. Freeze recipient and body for each idempotency key. On timeout retry the same payload and key within the provider window. Proposed delays are 1, 5, 20 and 60 minutes with jitter, respecting provider backoff. Resend documents a 24-hour key lifetime. Stop automatic retries earlier than expiry. Reconcile uncertain submissions with provider records before any new send. No exactly-once guarantee across providers.

| Event | Staff view and next step |
| --- | --- |
| Accepted | Await recipient-server feedback. Do not promise inbox placement. |
| Delivered | Record delivery time. Late acceptance must not downgrade delivery. |
| Deferred | Wait for provider outcome while the provider is still attempting delivery. |
| Permanent bounce or complaint | Suppress further sends to that address within scope, including pending jobs. Show a reason and require reviewed correction. |
| Late event after suppression | Preserve history without clearing suppression. Hold unmatched events for reconciliation. |

## Pilot runbook

Use a synthetic mailbox and record provider ID, Internet IDs, expected ticket, observed ticket, agent-visible state and timestamp for each run. Redact bodies and addresses in evidence.

- Round-trip plain text, HTML, changed subjects, stripped headers, long references, out-of-order replies and different senders. Expect the decision table above.
- Replay the same event, replay a message via a different event and interrupt the worker after acceptance. Prove one public reply and no unintended second send.
- Simulate a complaint, a hard bounce and a late success using provider test fixtures. Confirm that queued work honours suppression.
- Check inbox and spam placement manually for the controlled recipients. Record actual authentication results. No production cutover with an unresolved alignment failure or unexplained cross-thread append.
- For rollback, pause dispatch, restore the previous test route, reconcile queued and accepted IDs and resume only reviewed work. Keep inbound evidence available for review.
## Receive a local sample

Run `npm.cmd run stage` and `npm.cmd run mail:receive -- --sample` to generate one synthetic message in the North staging mailbox. The command signs the exact event bytes with an ephemeral local key and submits them through an in-process Fastify request. The regular web server has no inbound webhook enabled. The simulated provider's raw fixture remains in PostgreSQL for repeat retrieval. Use synthetic data only.

Run `npm.cmd run mail:receive` without the sample option to fetch up to 25 eligible records without creating a new message. Each acknowledged callback has a durable event row. A separate unique provider record queues the fetch once. The worker locks one job at a time and skips busy rows. Failed reads wait 15 then 30 seconds before a third failure moves them to review. Each fetch has a three-second budget. A stopped transaction returns the job to the queue. A fetched record is ready for threading or held with a reason. The worker stores selected headers and text only. The parser limits input to 2 MiB, headers to 64 KiB, depth to ten and parts to 60. Attachments and unsupported content remain held. Before any real transport is introduced, establish raw fixture retention and provider recovery limits.
## Route a fetched message

The receive command also drains up to 25 ready messages. A separate transaction locks one receipt, resolves the mailbox's case-sensitive bracketed message identifiers, locks matching tickets, rechecks the verified address and writes the decision with the ticket and identifier map. A repeated Internet ID with identical normalised content is ignored. Changed content, uncertain parents, mismatched ticket hints, missing IDs and replies with stripped references are held. The parser deliberately supports a conservative subset of message IDs. Automated messages and loops produce no response.

Email contacts have an inactive, channel-only author record scoped to the mailbox. They cannot sign in or appear in member administration. An identical portal email cannot silently acquire the email conversation. The staff view shows the verified address. The lifecycle is shared with the portal, including reopening and linking a new request after closure. The 17 labelled inputs in evals/thread.json are replayed as MIME through the fetch worker and PostgreSQL routing tests in addition to the reference checks.
## Queue and dispatch a local reply

Open an email ticket as staff. Sending a public reply writes a message and a frozen outbox row in the same transaction. A private note or portal-only reply never creates mail work. Run `npm.cmd run mail:send` to dispatch up to 25 due jobs into the local simulated receiver. Refresh the ticket to see the delivery label. Accepted means the simulator recorded the message. It says nothing about inbox placement.

Each attempt uses the same job ID and frozen destination, subject, text and most recent 20 linked mail IDs. The last parent is the In-Reply-To value. The worker persists uncertainty before delivery. A lost acknowledgement leaves that job eligible after a delay, with one, five, twenty and sixty minute intervals plus jitter. Five attempts or twenty hours end automatic retries. Later replies on the same ticket wait behind unresolved uncertainty. Inspect provider receipts by job ID before any manual action. No external provider is configured.
## Simulate delivery feedback

After a local send run `npm.cmd run mail:feedback -- 1 deferred` with the North ticket number and one of deferred, delivered, bounce or complaint. This operator command invokes the internal simulator for the latest accepted job. The event endpoint, when instantiated by the local adapter, verifies the signed raw payload. Refresh the staff conversation and open Delivery history to see matched outcomes in receipt order. Unmatched recipient or provider identifiers are retained for reconciliation.

A deferred response stays with the provider. It never requeues the reply. A bounce means permanent failure in this simulator. A permanent bounce or complaint blocks future emails to that address across the workspace, including queued work. An already dispatched attempt cannot be recalled. Review the history, verify a corrected contact via a separate channel and use a private note for internal discussion. There is no automatic unblock or operator override. Use isolated fixtures for suppression exercises.
## Operations rehearsal · 14 December 2026

Sign in as admin and open Mail operations. Pause sending before disabling the inbound route. A paused worker skips new dispatches. In-flight attempts can finish. The disabled route returns a retryable error for new events before acknowledgement. Restore the route, reconcile held messages and outstanding attempts, confirm suppression totals and only then resume sending. Failed attempts counts outstanding failed fetches and uncertain attempts. Queue age is in seconds. Refresh for a new measurement.

The first 25 held records are available in oldest-first order. Record a short reason without message text. Only an ambiguous thread with verified sender evidence can be released as new or matched to the same mailbox and requester. Confirm a match by entering the exact workspace ticket number. Unverified or unsupported mail requires separate verification and can only be dismissed from this screen. The decision is audited with the operator identity and creates no automatic response.

| Local evidence | Result |
| --- | --- |
| Simulated routing | Disabled route returned 503 with zero recorded receipts. Restoring it accepted the replay. An unavailable provider left one outstanding attempt. A second event did not duplicate work. |
| Dispatch outage | A paused dispatch sent nothing. Resume delivered one simulated message and another pause and resume left the count at one. |
| Thread and content | 17 labelled routing cases plus changed subject, 40 older references, HTML-only conversion and stripped headers. BUG-014 corrected the HTML case. |
| Delivery | A lost acknowledgement was retried with one receiver record. Late delivery failed to override either a complaint or hard bounce. |
| Review | Wrong workspace, staff without admin rights, unverified sender, wrong participant and second decision refused. Three decisions produced three audit records and zero replies. |
| Live gate | [#87](https://github.com/decagondev/freshdesk-lite/issues/87) remains open. The changes only affect staging. No DNS operation, customer send or inbox placement check occurred. |
## Optional screenshots · local only

The default is off. Run `npm.cmd run screenshots -- north simulated`, then reload the portal. Use only synthetic images. One PNG or JPEG up to 512 KiB can accompany a portal request, a portal reply or a staff-only note. Incoming mail with a text part may include one screenshot. This screenshot switch cannot send email attachments. For simulated document exchange see [reviewed mail files](documents.md#simulated-email). Use `npm.cmd run screenshots -- north outage` to exercise unavailability and `npm.cmd run screenshots -- north off` to disable uploads and downloads.

Screening in this simulation checks the declared format against decoded metadata, limits the decoder to four million pixels and one frame and re-encodes an accepted image to PNG without copying its original metadata. It also bounds the output at 512 KiB. A failed screen leaves a withheld label. The browser blocks oversized files before transfer. A valid, authenticated request for a screenshot grants the current user 60 seconds to download. Each read rechecks workspace, role, current membership, feature switch and message visibility. Screenshots of private notes stay staff-only. The journal never reads stored screenshots.

This simulation supplies no production malware scanning service. Keep the flag off for live use pending a real scanner, retention policy and independent validation. Retain the database during rollback.
## Reviewed copies · local only

A public email reply starts with just the requester. To copy someone, add up to ten comma-separated synthetic addresses ending in `.example`. Choose **Review recipients**, check the To and CC lines and excluded addresses, then **Confirm and send**. Each recipient can see the full approved To and CC headers. Remove an address by editing the field and reviewing again. A blank field sends only to the requester. Staff can check delivery per copy on the original message. Incoming participants, previous copies, hidden recipients and private notes never populate this field.

The staff `POST /v1/agent/tickets/:id/audience` preview takes `body` and `cc` plus If-Match and a new request key. Only the returned `approval` object can add copies to a reply. It binds the actor, workspace, mailbox, requester, ordered eligible list, reply text, version and ten-minute expiry. Refresh after a restart or expiry. The server rechecks suppressions before accepting the reply. A subsequent block stops the individual envelope at dispatch. The already reviewed visible headers remain frozen, including if another envelope is subsequently blocked. No provider can recall an accepted message.

Migration 044 protects the queued content. Row zero is the authoritative send snapshot. Each additional row has its own delivery key and receipt. One uncertain recipient can retry independently while later messages on this ticket wait. The simulator only delivers to the envelope destination. Copies omit earlier thread references. Never pass these headers to a provider that expands them into additional deliveries. See [the partial acceptance fixture](../evals/mail-audience.json) and [the replay test](../tests/service/mail-audience.test.ts).

For rollback pause dispatch, remove the CC input and reject new approvals. Retain migration 044, the copy-aware timeline and worker for pending or uncertain messages. Reconcile receipts before resuming. Live mail remains gated by #87.
## Formatted email and reviewed quotations

Agent email produces plain text and HTML alternatives for the same envelope. Plain text retains the original emphasis markers. HTML supports paragraphs, line breaks and short spans delimited by double asterisks. All user markup becomes literal text. There are no embedded links, scripts, styles or remote images in the renderer. The simulator uses deterministic MIME boundaries and base64 for each part. Existing plain-only jobs and other notifications keep their original representation.

**Quote a public message** is optional. Select one message and review the original text and the listed recipients before confirmation. The requester can receive their own question. Only a recipient with confirmed delivery of a previous staff reply can receive that reply as a quotation. A copied header or provider acceptance alone cannot establish delivery. Private notes, earlier rendered quotations, attachments and other tickets are excluded. Removing a recipient or a change to delivery evidence requires another review. The transcript stores the agent's reply once, with each rendered alternative fixed on its own delivery.

The audience preview accepts an optional `quote` message identifier. Use the signed approval unchanged. Supplying HTML or a quote directly to the reply endpoint is rejected. [The MIME fixture](../evals/mail-format.json) and [the service test](../tests/service/mail-format.test.ts) exercise new recipients, private notes, inert markup, feedback changes and receipt replay. Disable new formatted sends and quote previews to roll back. Keep the renderer for existing queued envelopes until all receipts reconcile.
## Automatic mail and sender bursts

The simulator marks generated notices with `Auto-Submitted` and requests suppression of automatic responses. Explicit automatic replies and own aliases are ignored. Non-delivery reports and empty return paths go to review without creating suppression records. Only verified provider feedback changes delivery preferences. Subject hints and common automated senders are less certain, so an administrator can inspect and dismiss them. The English subject heuristics can miss other languages and can flag ordinary requests.

The initial staging limit is twelve accepted messages in any sixty seconds per verified address, workspace and canonical mailbox. All aliases share the window. Count valid admissions after duplicate detection, under a lock shared by workers. Message dates never set the clock. Excess mail stays held as `sender_burst` without a ticket or receipt notification. Check the mailbox and sender separately before dismissal. New mail resumes automatically as earlier admissions expire. Never bulk-release held mail on restart.

See the [intake cases](../evals/mail-intake.json) and [concurrent worker test](../tests/service/mail-intake.test.ts). To revert the limit, pause inbound routing and customer notices, retain migration 045 and held records, then replace the admission policy. Verify automatic mail exclusion and one ordinary receipt before resuming.
