# Agent knowledge and productivity

## Staff guides · #173

In Staff guides an administrator can enable the collection, choose an active team, save a draft and approve its saved audience and text together. A later draft leaves the previous approval unchanged. Withdrawal removes the approved version from the library. Recheck the saved team before reapproving. Administrators can inspect drafts and approvals across their own workspace. Agents need current membership even with workspace-wide ticket visibility. A retired team has no library.

The collection starts off. Disabling hides it on the next request and preserves the version ledger. Re-enabling restores approvals for active teams. Already viewed text cannot be recalled. Use withdrawal for individual removals. The collection has no public route, article feed, drafting source or conversion to a public article.

Run `node --env-file=.local/staging.env --test tests/service/internal.test.ts tests/journeys/internal.test.ts` with disposable staging. Compare a matching public article through staff approval, audience transfer, removal and withdrawal.
