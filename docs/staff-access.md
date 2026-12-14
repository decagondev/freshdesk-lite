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
