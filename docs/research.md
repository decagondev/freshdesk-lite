# What to borrow from Freshdesk

Research snapshot · 13 December 2026 · Primary product documentation, protocol standards and vendor guides. This is a desk study. No Freshdesk account, customer mail, trial tenant, provider spend or production configuration was involved. Feature availability can differ by plan and account generation. All scope, thresholds and technology choices below are proposals for this project.

## Recommendation

Start with a reliable conversation. A requester submits a question, an agent claims it, adds context for a colleague, answers in public and resolves the request. A follow-up reopens that same history. Make this work in a browser before turning on a support mailbox. The same history can then accept mail and later chat. The most expensive mistake for a small desk is sending the wrong history to the wrong person.

Aim first at a small support team sharing one inbox, one brand and one language. Use a dedicated pilot mailbox. Keep the workspace boundary even for the first team. Exclude SLA calculations, business-hour calendars, breach escalations, billing, advanced reporting, marketplace hosting and pixel-for-pixel UI replication. Neither a rule builder nor an AI subscription is needed to answer the first customer.

## Findings and scope decisions

| Area | Observed behaviour and evidence | Decision for this build |
| --- | --- | --- |
| Agent queue | [List views](https://support.freshdesk.com/support/solutions/articles/37559-filtering-tickets-using-views) combine filters and reusable views. [Ticket fields](https://support.freshdesk.com/support/solutions/articles/50000010094-understand-and-customize-ticket-fields) capture lifecycle and priority. | I01–03. Default to Unassigned, Mine and All. Sort by recent activity with a tie-breaker. Show priority, owner and status together. Defer custom fields, saved-view sharing and bulk edits. |
| Working a ticket | [Processing a ticket](https://support.freshdesk.com/support/solutions/articles/231527) includes replies, notes, forwarding, merge and other actions. [Roles and scope](https://support.freshdesk.com/support/solutions/articles/97079-ticket-scope-vs-agent-role-what-s-the-difference) distinguish permitted actions from visible tickets. | T01–03. Keep private notes separate from the reply composer. Validate both membership and ticket visibility for every access. Avoid forwarding and merge until recipient policy and audit are proven. |
| Portal | [Customer portal](https://support.freshdesk.com/support/solutions/articles/37540-using-the-customer-support-portal) supports account activation, ticket creation and progress tracking. | P01–02. Start with verified accounts, an accessible form, My requests and public history. Exclude company-wide sharing, anonymous history links and forums. |
| Inbound mail | Freshdesk combines [message markers and participant checks](https://support.freshdesk.com/support/solutions/articles/50000009268) and exposes [advanced settings](https://support.freshdesk.com/support/solutions/articles/50000009270). Message identifiers and participants can be lost during forwarding. | M01–06. Use actual header references plus a trusted requester and mailbox. Treat a subject number as a hint. Review conflicts. No hidden HTML marker, permissive CC matching or automatic fuzzy merge. [Decision table](email.md). |
| Knowledge | [Knowledge structure](https://support.freshdesk.com/support/solutions/articles/37611-setting-up-your-knowledge-base) groups articles under categories and folders. [Content management](https://support.freshdesk.com/support/solutions/articles/213271-manage-your-knowledge-base) includes lifecycle operations. | K01–02. One category and folder level, one published revision per article. Use Postgres text search with a higher title weight. Add search before the form without blocking submission. |
| Repeat answers | [Canned responses](https://support.freshdesk.com/support/solutions/articles/37577) use folders, sharing and dynamic ticket values. | K03–04. Make personal and team snippets searchable. Restrict substitutions to requester display name and ticket number, preview, edit and explicitly send. No executable expressions. |
| AI help | [Reply Suggester](https://support.freshdesk.com/support/solutions/articles/50000014078) surfaces drafts and supporting context, including knowledge and related material where configured. | A01–04. Use published same-workspace guidance only. Avoid past tickets as a retrieval source. Show revision links, offer abstention and keep agent review mandatory. Compare against the canned-only baseline. |
| Workflow | [Creation rules](https://support.freshdesk.com/support/solutions/articles/37614-managing-tickets-using-automation-rules-that-run-on-ticket-creation) are ordered. [Webhooks](https://support.freshdesk.com/support/solutions/articles/132589) can call external systems. | R01–02. Only if repetitive triage is observed, enable first-match creation rules on mailbox and subject with priority or assignment actions. Preview on examples first. No recursive triggers, timers or external calls inside the rule evaluator. |
| Browser chat | Freshdesk distinguishes basic widget functions from Omni live chat. [Widget guide](https://support.freshdesk.com/support/solutions/articles/50000011578-create-widgets) and [chat guide](https://support.freshdesk.com/support/solutions/articles/50000011769-overview-of-web-chat-channel) describe articles, forms and conversation capture. | C01–02. Start with embedded search and offline intake. Trial live chat only with staffed coverage and a clear offline path. |
| Messaging and phone | [Channel threading](https://support.freshdesk.com/support/solutions/articles/50000011687-understand-threading-logic) varies by channel. [Voice](https://support.freshdesk.com/support/solutions/articles/50000014391-connect-your-voice-channel) includes call-to-ticket handling. | C03–05. One messaging provider behind a flag. Start voice with manual callback tickets. Defer a phone system, transcripts, audio storage and outbound dialling. |
| Interoperability | [Freshdesk API v2](https://developers.freshdesk.com/api/) exposes ticket and conversation resources, pagination and rate-limit feedback. | Keep external IDs separate from local IDs. If migration becomes necessary, sample a read-only export first, preserve private flags and original authors, checkpoint pages and honour Retry-After. No migration implied by this project. |

## What would change the plan

| Decision | First choice and reasoning | Change when |
| --- | --- | --- |
| Build or configure | Build the small workflow if ownership of customer experience, data boundaries or future custom behaviour matters. An existing helpdesk remains a sensible operational benchmark. | Before a wider rollout compare seats, setup, mailbox operations, on-call cover and maintenance against an actual vendor quote. Stop expanding if the benchmark wins on the team's priorities. |
| Portal or email first | Portal-first makes state and visibility observable before asynchronous delivery complicates failures. Run the M01 feasibility experiment early if mail is the main intake channel. | If a dedicated receiving subdomain is impossible, evaluate an existing mailbox adapter with its own sync and deduplication tests. |
| Search | Text retrieval gives traceable matches and immediate unpublishing in the primary database. | Add semantic retrieval only after inspecting missed matches on labelled questions. Keep the same permission filter and quality gate. |
| AI | Manual snippets and cited extraction provide a low-cost comparison. | Introduce a hosted generator only if it saves agent time at acceptable accuracy, sensitivity and spend. |
| Extra channels | Additional inbox traffic needs an owner, identity rules, staffing and recovery. | Count unmet contacts by channel. Pilot the most requested one with a named owner and rollback switch. |

## Pilot measurement

For a week, record current volume by channel, time to find and answer a routine question, duplicate tickets, and repeated topics. Use synthetic examples during engineering. With pilot approval, compare equivalent tasks across the old and new workflows. Report counts and denominators alongside medians. Treat any private disclosure, wrong-thread append or unintended send as a stop condition.

- **Queue usability.** Ask two agents to claim, hand off and resolve five labelled tasks each. Observe switches between screens, stale edits and unanswered requests. Investigate each failed task.
- **Self-service.** Count successful article searches, zero-result terms and article helpfulness votes if introduced. A visit without a ticket is insufficient evidence of a resolution.
- **Email.** Sample threaded replies manually. Track correct appends per eligible reply, false appends, holds and duplicates per inbound message. Inspect delivery feedback separately from acceptance.
- **Assistance.** Compare time to reviewed answer, discard reasons, evidence quality and cost per accepted draft on matched tasks. Do not reward high acceptance when facts are wrong.

No volume, provider budget, region, retention duration or team capacity was supplied. Set these with the pilot owner before live intake. Estimate monthly cost from hosting, database, backups, inbound and outbound units, model tokens, messaging conversations, phone minutes and support hours. Record provider prices and assumptions at procurement time.

## Worked example

Maya asks where to find an invoice. Alex claims the request and adds an internal note about checking the account. The suggested answer points to the published billing article. Alex edits it and sends. The portal shows the answer without the note. An email reply carrying the right parent from the verified requester reopens the resolved ticket. A forwarded copy from a colleague goes to review. If the article is withdrawn, the draft must be regenerated or written manually.

The [local lab](../README.md) exercises the portal half of this example. The mail decision and the draft baseline have separate [offline tests](quality.md).
