# Agent knowledge and productivity

## Staff guides · #173

In Staff guides an administrator can enable the collection, choose an active team, save a draft and approve its saved audience and text together. A later draft leaves the previous approval unchanged. Withdrawal removes the approved version from the library. Recheck the saved team before reapproving. Administrators can inspect drafts and approvals across their own workspace. Agents need current membership even with workspace-wide ticket visibility. A retired team has no library.

The collection starts off. Disabling hides it on the next request and preserves the version ledger. Re-enabling restores approvals for active teams. Already viewed text cannot be recalled. Use withdrawal for individual removals. The collection has no public route, article feed, drafting source or conversion to a public article.

Run `node --env-file=.local/staging.env --test tests/service/internal.test.ts tests/journeys/internal.test.ts` with disposable staging. Compare a matching public article through staff approval, audience transfer, removal and withdrawal.
## Reviewing excerpts · #174

In a public reply use Search public articles. In a private note use Search staff guides. Enter words from the title or body and choose a result. Review the first 600 characters, then explicitly insert them into the current draft. The first 20 matches are ordered by title. Narrow the search for more specific results. The lookup never posts a message.

Insertion repeats the permission and publication check using the destination, ticket and displayed revision. A stale result requires a new search. Switching modes closes the preview. The two drafts stay separate. Review who else can see a saved private note. All staff with ticket access can read it, even if the original team later changes. The tool cannot prevent manual copying or recall an excerpt already inserted into free text.

Withdraw the guide or public article to prevent new insertion. Disable Staff guides to suspend the whole internal collection. Run the service and journey tests named `references.test.ts` for the withdrawal and permission checks.
## Suggestion feedback · #175

An administrator can choose Off (the default), Local only or Local and simulated connector in Connectors. This setting does not enable drafting. With drafting available, an agent can rate their own recent suggestions in an open reply composer, including a discarded suggestion. Select Helpful or Unhelpful and one listed reason. Save again to correct it. The list shows up to twenty suggestions for this agent and ticket.

An edit creates a new version. Replaying an earlier save leaves the current version in place. The simulated receipt contains only suggestion ID, version, rating and reason. Use the highest version per suggestion. No free text, identity, ticket ID or article content enters that event. There is no network delivery or backlog. Turning feedback off hides past ratings and blocks writes and retries. Re-enabling retains history without sending ratings made in local-only mode.

Run both `ratings.test.ts` suites to check scoped access, simultaneous edits, retries, mobile corrections and the exact event shape.
## Classification review · #176

Turn on Classification suggestions in Connectors. On a typed request, select Suggest classification. The local matcher sees the last public requester message and eligible public options for unanswered fields. It looks for one complete option label of at least three characters after normalising words. Dependent options need an existing matching parent. A restricted subject or message, ambiguity, common negations and messages over 600 characters lead to manual review. The matcher has no access to replies from other staff or private notes. It cannot infer synonyms or reliably interpret all negations.

Review the field, choice and explanation. Save pending detail edits first. Confirm within 15 minutes. The service checks the actor, workspace, ticket and form versions and repeats the match under lock before the ordinary field update. A changed form, invalid value or concurrent edit requires another preview. Replies and notes remain separate. Disable classification to block new previews and confirmations. Previous answers stay in ticket history and can be corrected manually.

The eleven labelled inputs in [classification.json](../evals/classification.json) map text to a choice key or abstention reason. Run the `classify.test.ts` suites to check the labels, private marker, actor isolation, malformed proposals, retired choices and competing updates.
## Action presets · #177

Enable presets in Connectors. Open a ticket of the desired type and group. An active group lead or administrator can create and archive presets here. Administrators manage the ungrouped collection. Presets are immutable. Archive and replace one to change its actions. A preset may set priority, open, pending or resolved status, one visible checkbox or final choice and one shared saved reply. It cannot set arbitrary text, change ownership, close history or send a message.

A member with ticket access can preview the preset. The service checks the actual proposed transition and required fields in a database savepoint and rolls back the dry run. Review the rendered reply and changes together. Apply within ten minutes. A modified reply, changed form, different reviewer, ticket version conflict or service restart requires a new preview. Client edits to ticket properties must be saved first. The service rechecks access and validation before committing. The browser appends the reviewed text to the editable reply. Sending is a separate decision. A browser interruption can lose unsaved drafts.

The preset path suppresses resolution notices, survey invitations and urgent connector alerts. Ticket history, clocks, survey invalidation on reopen and independently configured waiting rules still apply. The two `presets.test.ts` suites check these delivery boundaries, missing fields, lead removal, stale reviews, replay and mobile editing. To stop reuse, archive the preset or turn off the module. Undo earlier ticket changes through a valid manual transition.
## Collision hints · #178

Enable collision hints in Connectors. Staff opening the same ticket can see the names of other authorised viewers. Typing in either composer changes the hint to composing for 12 seconds. The browser sends a tab identifier, increasing sequence and activity state every five seconds while visible and on changes. Draft text stays in the browser. Multiple tabs for a colleague collapse into one hint, with composing taking precedence.

The local service keeps up to 4,096 short-lived entries in memory. Each expires 18 seconds after its last accepted update. Ticket access is checked for both sides on refresh. Hidden tabs signal absence. On a disconnect, hints can briefly lag until expiry. Reconnection sends the current state. Disabling the switch or restarting the single service clears the hints. This local simulation does not coordinate multiple service instances.

Presence never locks tickets or replaces version checks. A failed hint request leaves editing available. The two `presence.test.ts` suites use a simulated clock, multiple tabs, membership removal, offline recovery and a failed hint request during a version conflict.
## Specialist routing · #179

In Routing rules, add skill codes to an active group first. This replaces its versioned list. A skill belongs to the group. It does not certify an individual. Choose a product option and optionally a direct module on the same public form. Pair this path with a group skill and, optionally, a named group member. Leave the owner empty to prefer an eligible lead, then choose by stable member ID. This deterministic policy can favour one person. It does not balance workloads.

Preview a matching sample before publishing. Subject and mailbox conditions still apply. Only the first matching rule runs. The service validates the form path, group capability and readable membership. A missing skill, retired path or unavailable specialist at execution stops the matching rule for manual triage without applying its priority or trying a later rule. Missing answers do not match a specialist condition. A broader rule can still match. The staff timeline explains the initial target and omits field details if a condition later becomes hidden.

Creation uses saved intake values only. Confirming a suggested value later never routes an existing ticket. Replays preserve manual edits. Disable individual specialist rules to retain ordinary routing, or turn routing off for manual triage. Removing a skill takes effect on new requests. Run both `capabilities.test.ts` suites alongside the original routing and application tests.
