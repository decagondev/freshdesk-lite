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
