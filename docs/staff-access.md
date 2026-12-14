# Team access

An administrator can set an active agent's access under **Staff access**. Group members and leads are maintained under **Groups**. A change takes effect on subsequent requests even when a staff member is already signed in. Check current assignments before narrowing access. A ticket can become invisible to its existing owner. An administrator can still reassign it.

| Profile | Teams | Owned tickets | Tickets without an owner |
| --- | --- | --- | --- |
| Workspace agent | All, including no group | All | Included |
| Restricted agent | Active groups the agent belongs to | Own only | Explicit exception |
| Scoped lead | Active groups the agent leads | Any owner | Explicit exception |

The outside-groups exception adds other teams and tickets without a group. The unassigned exception adds tickets without an owner. An unowned ticket without a group needs both exceptions. A restricted agent with both exceptions still cannot see another agent's assigned cases. For a group claim the owner must be an active member of that group. Neither exception crosses a workspace boundary.

The default for existing staff is unchanged. Administrators retain workspace access. Requesters keep their own portal only. Review changes by actor and version in the staff access history. Switching to Workspace agent deliberately broadens visibility. Revert a policy by restoring the last approved settings.

The [role matrix](../evals/staff-access.json) uses three rows of three tickets. The first group is led, the second joined and the third has no group. In each row, the first ticket is assigned to the agent, the second to a peer and the third has no owner. Tests compare lists, counts and each individual read, then remove membership.
## When access changes

Open the inbox again after changing the roster. Search, counts, saved views and **Download this page (JSON)** use the same visible set on each request. The download contains at most 25 numbers, subjects, states and priorities. A new request reflects intervening changes. It excludes contacts, notes, message bodies and files. Previously downloaded files cannot be recalled.

A restricted agent or lead can use saved replies, prior cases, chat threads, callbacks, draft previews and simulated engineering links for visible tickets. A call needs a confirmed visible reference. New unassigned chat intake needs both exceptions. Workspace directories, article editing and unlinked voice intake stay with workspace staff. Group leads can manage their led rosters. Directory names for assignment and workflow choices are workspace configuration. Tags in a limited agent's filter list must appear on visible work.

After removal, check both a related case and the old link. The first loses the reference and the second returns the same response as an unknown ticket. Grant redemption, command replay, suggestion review and simulated dispatch all check eligibility again. A queued staff alert is suppressed and a queued engineering request is denied when access is gone. Previously delivered output and information already displayed cannot be recalled. To roll back this slice, restore the prior route restrictions before reverting scoped queries.
## Bulk preview

On an inbox page, administrators and scoped leads can expand **Bulk changes**, select up to 25 tickets and preview a change. Leads can act only on their active led teams, even with a wider reading exception. Choose an owner in the current group, remove ownership, add or remove a tag, or close resolved requests. A preview does not save a change or send an alert.

Review each result. Resolve an open ticket before closure and fill required fields first. Refresh stale versions. Unavailable tickets show no subject or reference. Changing the selection or proposed action discards the preview. The preview is a snapshot and confers no ongoing access.
## Apply and recover

Select **Apply eligible changes** after reviewing the results. Only the eligible subset enters the request. The review is bound to the operator, workspace, IDs, versions and requested change. Start within ten minutes. Refresh and preview again if an unaccepted review expires or the process restarts.

Each row runs as a separate ticket update. A changed version, revoked permission or newly required answer can block one row while others finish. The result lists the outcome for each submitted ticket. On an interrupted connection use **Retry reviewed changes** in the same tab. The service records acceptance before the first update and keeps successful receipts with their updates. The same request can resume after a service restart. Access is checked even before showing an earlier success. No client-side copy is kept after the tab closes. Refresh the queue to verify current assignments and history before starting a different batch.

To stop further use, remove the commit route and button together. Keep the receipts and ticket history. Reverse ownership and tags with a fresh reviewed change. Closed tickets stay closed and follow-up needs a new linked request.
